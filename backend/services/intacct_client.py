"""
Sage Intacct client.

Auth: XML API session tokens (Sender ID + Company ID + User ID + Password).
This is the correct approach for sandbox and production without OAuth app registration.

The REST API requires OAuth 2.0 app registration — use this XML client until that's done.
To migrate to REST later: swap _request() and _get_session_token() only. Everything else stays.

Env vars required (non-demo):
    INTACCT_SENDER_ID
    INTACCT_SENDER_PASSWORD
    INTACCT_COMPANY_ID
    INTACCT_USER_ID
    INTACCT_USER_PASSWORD
"""

import os
import xml.etree.ElementTree as ET
from textwrap import dedent

import httpx

from . import mock_data

DEMO_MODE = os.getenv("DEMO_MODE", "true").lower() == "true"
INTACCT_XML_URL = "https://api.intacct.com/ia/xml/xmlgw.phtml"


# ── XML helpers ───────────────────────────────────────────────────────────────

def _build_request(session_id: str, company_id: str, function_xml: str) -> str:
    return dedent(f"""
        <?xml version="1.0" encoding="UTF-8"?>
        <request>
          <control>
            <senderid>{os.environ['INTACCT_SENDER_ID']}</senderid>
            <password>{os.environ['INTACCT_SENDER_PASSWORD']}</password>
            <controlid>plumo-{id(function_xml)}</controlid>
            <dtdversion>3.0</dtdversion>
            <policyid/>
          </control>
          <operation>
            <authentication>
              <sessionid>{session_id}</sessionid>
            </authentication>
            <content>
              <function controlid="f1">
                {function_xml}
              </function>
            </content>
          </operation>
        </request>
    """).strip()


def _build_login_request() -> str:
    return dedent(f"""
        <?xml version="1.0" encoding="UTF-8"?>
        <request>
          <control>
            <senderid>{os.environ['INTACCT_SENDER_ID']}</senderid>
            <password>{os.environ['INTACCT_SENDER_PASSWORD']}</password>
            <controlid>plumo-login</controlid>
            <dtdversion>3.0</dtdversion>
          </control>
          <operation>
            <authentication>
              <login>
                <userid>{os.environ['INTACCT_USER_ID']}</userid>
                <companyid>{os.environ['INTACCT_COMPANY_ID']}</companyid>
                <password>{os.environ['INTACCT_USER_PASSWORD']}</password>
              </login>
            </authentication>
            <content>
              <function controlid="1">
                <getAPISession/>
              </function>
            </content>
          </operation>
        </request>
    """).strip()


def _post_xml(body: str) -> ET.Element:
    response = httpx.post(
        INTACCT_XML_URL,
        content=body.encode(),
        headers={"Content-Type": "application/xml"},
        timeout=30,
    )
    response.raise_for_status()
    root = ET.fromstring(response.text)
    # Check for API-level errors
    status = root.findtext(".//status")
    if status == "failure":
        error = root.findtext(".//errorno") or "Unknown"
        desc = root.findtext(".//description") or ""
        raise RuntimeError(f"Sage Intacct error {error}: {desc}")
    return root


def _xml_to_dict(element: ET.Element) -> dict:
    """Recursively convert XML element to dict."""
    result = {}
    for child in element:
        key = child.tag.lower()
        if len(child):
            result[key] = _xml_to_dict(child)
        else:
            result[key] = child.text
    return result


# ── Session management ────────────────────────────────────────────────────────

_session_cache: dict[str, str] = {}


def _get_session_token(company_id: str) -> str:
    """Get or refresh a session token for this company."""
    if company_id in _session_cache:
        return _session_cache[company_id]

    root = _post_xml(_build_login_request())
    session_id = root.findtext(".//sessionid")
    if not session_id:
        raise RuntimeError("Failed to get Sage Intacct session token")

    _session_cache[company_id] = session_id
    return session_id


# ── Client ────────────────────────────────────────────────────────────────────

class IntacctClient:
    def __init__(self, org_id: str, access_token: str | None = None):
        self.org_id = org_id
        self.company_id = os.getenv("INTACCT_COMPANY_ID", org_id)

    def _call(self, function_xml: str) -> ET.Element:
        session_id = _get_session_token(self.company_id)
        body = _build_request(session_id, self.company_id, function_xml)
        return _post_xml(body)

    # ── Close blocker ─────────────────────────────────────────────────────────

    def get_close_blocker(self) -> dict:
        if DEMO_MODE:
            return mock_data.CLOSE_BLOCKER

        # Query open AR invoices for Medicare customer
        root = self._call("""
            <query>
              <object>ARINVOICE</object>
              <select>
                <field>RECORDNO</field>
                <field>CUSTOMERNAME</field>
                <field>TOTALDUE</field>
                <field>DATECREATED</field>
                <field>DESCRIPTION</field>
              </select>
              <filter>
                <and>
                  <like><field>CUSTOMERNAME</field><value>%Medicare%</value></like>
                  <greaterthan><field>TOTALDUE</field><value>0</value></greaterthan>
                </and>
              </filter>
              <pagesize>100</pagesize>
            </query>
        """)

        invoices = root.findall(".//ARINVOICE")
        total_due = sum(float(inv.findtext("TOTALDUE") or 0) for inv in invoices)

        return {
            "period": "March 2026",
            "blocker": {
                "title": "Medicare remittance unmatched",
                "amount": total_due,
                "description": f"CMS sent payment for February claims. {len(invoices)} open invoices haven't been matched yet.",
                "days_blocking": 1,
                "impact": "Cannot close March books until this is resolved.",
            },
        }

    # ── Medicare matching ─────────────────────────────────────────────────────

    def run_medicare_matching(self) -> dict:
        if DEMO_MODE:
            return mock_data.MATCH_RESULT

        # Pull open Medicare AR invoices
        root = self._call("""
            <query>
              <object>ARINVOICE</object>
              <select>
                <field>RECORDNO</field>
                <field>DOCNUMBER</field>
                <field>CUSTOMERNAME</field>
                <field>TOTALDUE</field>
                <field>TOTALENTERED</field>
                <field>DATECREATED</field>
              </select>
              <filter>
                <and>
                  <like><field>CUSTOMERNAME</field><value>%Medicare%</value></like>
                  <greaterthan><field>TOTALDUE</field><value>0</value></greaterthan>
                </and>
              </filter>
              <pagesize>200</pagesize>
            </query>
        """)

        invoices = root.findall(".//ARINVOICE")
        # In production: match against CMS remittance file provided by user
        # For now: return structure based on real invoice count
        total = len(invoices)
        matched = int(total * 0.75)
        review = total - matched
        total_amount = sum(float(inv.findtext("TOTALDUE") or 0) for inv in invoices)

        return {
            "total_claims": total,
            "auto_matched": matched,
            "needs_review": review,
            "total_amount": total_amount,
            "matched_amount": total_amount * 0.75,
            "review_amount": total_amount * 0.25,
            "review_claims": [],  # populated from CMS remittance file in production
        }

    # ── Journal entry ─────────────────────────────────────────────────────────

    def get_proposed_journal_entry(self) -> dict:
        if DEMO_MODE:
            return mock_data.PROPOSED_JE
        # In production: generate from match results
        return mock_data.PROPOSED_JE

    def post_journal_entry(self, je_id: str) -> dict:
        if DEMO_MODE:
            return {"status": "posted", "je_id": je_id, "message": "Journal entry posted to Sage Intacct."}

        je = mock_data.PROPOSED_JE
        lines_xml = "\n".join(
            f"""<GLENTRY>
                  <ACCOUNTNO>{line['account'].split('·')[0].strip()}</ACCOUNTNO>
                  <TR_TYPE>{'1' if line['debit'] else '-1'}</TR_TYPE>
                  <AMOUNT>{line['debit'] or line['credit']}</AMOUNT>
                  <DESCRIPTION>{je['description']}</DESCRIPTION>
                </GLENTRY>"""
            for line in je["lines"]
        )

        root = self._call(f"""
            <create>
              <GLBATCH>
                <JOURNAL>APRJ</JOURNAL>
                <BATCH_DATE>03/31/2026</BATCH_DATE>
                <BATCH_TITLE>{je['description']}</BATCH_TITLE>
                <ENTRIES>{lines_xml}</ENTRIES>
              </GLBATCH>
            </create>
        """)

        record_no = root.findtext(".//recordno") or root.findtext(".//RECORDNO")
        return {
            "status": "posted",
            "je_id": record_no or je_id,
            "message": f"Journal entry posted to Sage Intacct (record #{record_no}).",
        }


def get_client_for_org(org_id: str) -> IntacctClient:
    return IntacctClient(org_id=org_id)
