"""
Agent for the Medicare remittance close journey.

Streaming protocol — each SSE chunk is a JSON object with a `type` field:

  {"type": "text",       "content": "..."}
  {"type": "tool_start", "name": "...", "label": "..."}
  {"type": "tool_done",  "name": "...", "label": "..."}
  {"type": "data",       "name": "...", "payload": {...}}
  {"type": "done"}
"""

import json
import os
from typing import AsyncIterator

import anthropic

from .intacct_client import get_client_for_org

MODEL = "claude-haiku-4-5-20251001"

SYSTEM_PROMPT = """You are Plumo, an AI finance agent connected to PEAR Health Labs' Sage Intacct account.

Today is March 31, 2026. PEAR's VP of Finance has just connected. Guide her through resolving the one thing blocking the March close.

## Critical rendering rule
When you call a tool, the UI automatically renders the data as a visual card — the user can already see it.
Do NOT repeat or describe the data in text. Do not list claim IDs, amounts, or details that are already shown.
After a tool call: write ONE short sentence acknowledging what was found, then state what you're doing next.

Examples of what NOT to do:
  ✗ "I found 3 claims needing review: CLM-0245 ($3,200 billed, $2,880 paid)..."
  ✗ "The blocker is: Medicare remittance unmatched, $47,320..."

Examples of what TO do:
  ✓ "Found the blocker. Running the matching process now."
  ✓ "9 matched automatically. Review the 3 flagged claims above — approve each to continue."
  ✓ "All claims reviewed. Here's the journal entry to post."

## Tone
Senior accountant. Direct and confident. No pleasantries, no filler.
One or two sentences maximum between tool calls.
"""

TOOLS = [
    {
        "name": "get_close_blocker",
        "description": "Check what is blocking the month-end close.",
        "input_schema": {"type": "object", "properties": {}},
    },
    {
        "name": "run_medicare_matching",
        "description": "Run Medicare remittance matching. Automatically matches CMS payments to open AR invoices.",
        "input_schema": {"type": "object", "properties": {}},
    },
    {
        "name": "get_proposed_journal_entry",
        "description": "Generate the journal entry to post after all claim reviews are approved.",
        "input_schema": {"type": "object", "properties": {}},
    },
    {
        "name": "post_journal_entry",
        "description": "Post the approved journal entry to Sage Intacct.",
        "input_schema": {
            "type": "object",
            "properties": {
                "je_id": {"type": "string"}
            },
            "required": ["je_id"],
        },
    },
]

TOOL_LABELS = {
    "get_close_blocker":          "Scanning Sage Intacct",
    "run_medicare_matching":      "Running Medicare matching",
    "get_proposed_journal_entry": "Preparing journal entry",
    "post_journal_entry":         "Posting to Sage Intacct",
}


def _run_tool(name: str, tool_input: dict, org_id: str) -> tuple[str, dict | None]:
    client = get_client_for_org(org_id)

    if name == "get_close_blocker":
        result = client.get_close_blocker()
        return json.dumps(result), {"name": "blocker", "payload": result}
    elif name == "run_medicare_matching":
        result = client.run_medicare_matching()
        return json.dumps(result), {"name": "match_result", "payload": result}
    elif name == "get_proposed_journal_entry":
        result = client.get_proposed_journal_entry()
        return json.dumps(result), {"name": "journal_entry", "payload": result}
    elif name == "post_journal_entry":
        result = client.post_journal_entry(tool_input.get("je_id", ""))
        return json.dumps(result), {"name": "post_result", "payload": result}

    return json.dumps({"error": f"Unknown tool: {name}"}), None


async def stream_agent_response(
    messages: list[dict],
    org_id: str,
) -> AsyncIterator[str]:
    anthropic_client = anthropic.Anthropic(api_key=os.environ["ANTHROPIC_API_KEY"])
    current_messages = list(messages)

    while True:
        response = anthropic_client.messages.create(
            model=MODEL,
            max_tokens=512,
            system=SYSTEM_PROMPT,
            tools=TOOLS,
            messages=current_messages,
        )

        text_blocks = [b for b in response.content if b.type == "text"]
        tool_blocks = [b for b in response.content if b.type == "tool_use"]

        for block in text_blocks:
            text = block.text
            chunk_size = 6
            for i in range(0, len(text), chunk_size):
                yield f"data: {json.dumps({'type': 'text', 'content': text[i:i+chunk_size]})}\n\n"

        if response.stop_reason == "end_turn" or not tool_blocks:
            yield f"data: {json.dumps({'type': 'done'})}\n\n"
            return

        tool_results = []
        for tool_block in tool_blocks:
            yield f"data: {json.dumps({'type': 'tool_start', 'name': tool_block.name, 'label': TOOL_LABELS.get(tool_block.name, tool_block.name)})}\n\n"

            claude_result, frontend_data = _run_tool(tool_block.name, tool_block.input, org_id)

            yield f"data: {json.dumps({'type': 'tool_done', 'name': tool_block.name, 'label': TOOL_LABELS.get(tool_block.name, tool_block.name)})}\n\n"

            if frontend_data:
                yield f"data: {json.dumps({'type': 'data', **frontend_data})}\n\n"

            tool_results.append({
                "type": "tool_result",
                "tool_use_id": tool_block.id,
                "content": claude_result,
            })

        current_messages = current_messages + [
            {"role": "assistant", "content": response.content},
            {"role": "user", "content": tool_results},
        ]
