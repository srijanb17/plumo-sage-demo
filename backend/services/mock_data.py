"""
Mock data for PEAR Health Labs — March 2026 close.
Story: CMS remittance for Feb arrived. $47,320 unmatched. Blocking close.
Agent matches 9/12 claims automatically. 3 need human review.
"""

# The single blocker surfaced on connect
CLOSE_BLOCKER = {
    "period": "March 2026",
    "blocker": {
        "title": "Medicare remittance unmatched",
        "amount": 47_320.00,
        "description": "CMS sent payment for February claims. 12 line items haven't been matched to invoices yet.",
        "days_blocking": 1,
        "impact": "Cannot close March books until this is resolved.",
    },
}

# Result of running the matching process
MATCH_RESULT = {
    "total_claims": 12,
    "auto_matched": 9,
    "needs_review": 3,
    "total_amount": 47_320.00,
    "matched_amount": 38_640.00,
    "review_amount": 8_680.00,
    "auto_matched_claims": [
        {"claim_id": "CLM-0241", "patient": "J. Martinez",   "billed": 850,   "paid": 850,   "status": "FULL_MATCH"},
        {"claim_id": "CLM-0242", "patient": "R. Thompson",   "billed": 1_200, "paid": 1_200, "status": "FULL_MATCH"},
        {"claim_id": "CLM-0243", "patient": "A. Patel",      "billed": 3_400, "paid": 3_400, "status": "FULL_MATCH"},
        {"claim_id": "CLM-0244", "patient": "S. Williams",   "billed": 950,   "paid": 950,   "status": "FULL_MATCH"},
        {"claim_id": "CLM-0246", "patient": "D. Kim",        "billed": 2_100, "paid": 2_100, "status": "FULL_MATCH"},
        {"claim_id": "CLM-0248", "patient": "T. Johnson",    "billed": 4_800, "paid": 4_800, "status": "FULL_MATCH"},
        {"claim_id": "CLM-0249", "patient": "M. Garcia",     "billed": 1_750, "paid": 1_750, "status": "FULL_MATCH"},
        {"claim_id": "CLM-0251", "patient": "L. Chen",       "billed": 5_200, "paid": 5_200, "status": "FULL_MATCH"},
        {"claim_id": "CLM-0252", "patient": "B. Anderson",   "billed": 18_390,"paid": 18_390,"status": "FULL_MATCH"},
    ],
    "review_claims": [
        {
            "claim_id": "CLM-0245",
            "patient": "K. Brown",
            "billed": 3_200.00,
            "paid": 2_880.00,
            "adjustment": 320.00,
            "adjustment_code": "CO-45",
            "adjustment_reason": "Charge exceeds fee schedule / maximum allowable",
            "invoice_ref": "INV-MED-0245",
            "recommended_action": "write_off",
            "recommendation_reason": "Standard Medicare contractual adjustment. Write off $320 to Contractual Adjustments.",
        },
        {
            "claim_id": "CLM-0247",
            "patient": "E. Rodriguez",
            "billed": 4_100.00,
            "paid": 2_870.00,
            "adjustment": 1_230.00,
            "adjustment_code": "CO-97",
            "adjustment_reason": "Payment adjusted because benefits for this service are included in the payment for another service",
            "invoice_ref": "INV-MED-0247",
            "recommended_action": "write_off",
            "recommendation_reason": "Bundled service adjustment — CMS bundled this claim with CLM-0246. Standard write-off applies.",
        },
        {
            "claim_id": "CLM-0250",
            "patient": "H. Wilson",
            "billed": 2_800.00,
            "paid": 2_930.00,
            "adjustment": -130.00,  # CMS paid MORE than billed — unusual
            "adjustment_code": "CR-01",
            "adjustment_reason": "Interest payment on delayed claim",
            "invoice_ref": "INV-MED-0250",
            "recommended_action": "post_interest_income",
            "recommendation_reason": "CMS paid $130 over invoice amount as interest on a delayed claim. Post $130 to Interest Income.",
        },
    ],
}

# Journal entry proposed after all reviews are approved
PROPOSED_JE = {
    "id": "je-medicare-feb-2026",
    "description": "February 2026 Medicare remittance — CMS-REM-2026-02",
    "period": "March 2026",
    "lines": [
        {
            "account": "1010 · Cash — Chase Operating",
            "debit": 47_320.00, "credit": None,
            "note": "Total CMS remittance received (9 auto-matched + 3 reviewed)",
        },
        {
            "account": "1200 · AR — Medicare",
            "debit": None, "credit": 38_640.00,
            "note": "Clears AR for 9 auto-matched claims (paid in full)",
        },
        {
            "account": "1200 · AR — Medicare",
            "debit": None, "credit": 10_100.00,
            "note": "Clears full AR balance for 3 reviewed claims (CLM-0245 $3,200 + CLM-0247 $4,100 + CLM-0250 $2,800)",
        },
        {
            "account": "6500 · Contractual Adjustments — Medicare",
            "debit": 1_550.00, "credit": None,
            "note": "CMS-allowed write-offs: CO-45 $320 (CLM-0245) + CO-97 $1,230 (CLM-0247)",
        },
        {
            "account": "4800 · Interest Income",
            "debit": None, "credit": 130.00,
            "note": "CMS interest on delayed claim CLM-0250 (paid $130 over invoice)",
        },
    ],
    "total_debit": 48_870.00,
    "total_credit": 48_870.00,
    "memo": (
        "Cash Dr $47,320 = 9 auto-matched ($38,640) + 3 reviewed ($8,680 net paid). "
        "AR cleared in two lines: $38,640 for auto-matched, $10,100 for reviewed (full invoice value). "
        "Difference on reviewed claims: $1,550 write-off (CMS contractual) + $130 interest income."
    ),
}
