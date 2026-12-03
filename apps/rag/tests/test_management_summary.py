import pytest
from pydantic import ValidationError

from app.generation import ManagementSummaryRequest, draft_management_summary


class StubClient:
    def __init__(self):
        self.messages = None

    async def complete(self, messages, *, max_tokens=None):
        self.messages = messages
        return "Inquiries were 10, compared with 8 previously.", None


def sample_payload():
    return ManagementSummaryRequest.model_validate(
        {
            "period": {"startDate": "2026-11-01", "endDate": "2026-11-30"},
            "figures": {
                "inquiries": 10,
                "previousInquiries": 8,
                "escalations": 1,
                "previousEscalations": 2,
                "escalationRate": 0.1,
                "previousEscalationRate": 0.25,
                "medianResponseTimeMs": 2500,
                "previousMedianResponseTimeMs": 3000,
                "p95ResponseTimeMs": None,
                "previousP95ResponseTimeMs": None,
                "byCategory": [{"code": "tracking", "count": 6}],
                "previousByCategory": [{"code": "tracking", "count": 5}],
                "sentiment": [{"label": "positive", "count": 4, "share": 0.5}],
                "previousSentiment": [{"label": "positive", "count": 3, "share": 0.5}],
                "deflection": {"version": 2, "numerator": 3, "denominator": 6, "rate": 0.5},
                "previousDeflection": {
                    "version": 2,
                    "numerator": 2,
                    "denominator": 8,
                    "rate": 0.25,
                },
            },
        }
    )


@pytest.mark.asyncio
async def test_management_summary_model_receives_aggregate_figures_only():
    client = StubClient()
    result = await draft_management_summary(sample_payload(), None, client)
    assert result == {"draft": "Inquiries were 10, compared with 8 previously."}
    assert "transcript" not in client.messages[1]["content"].lower()
    assert '"inquiries": 10' in client.messages[1]["content"]
    assert "metric label and unit beside every number" in client.messages[0]["content"]


def test_management_summary_rejects_transcript_fields():
    payload = sample_payload().model_dump()
    payload["transcript"] = "private conversation text"
    with pytest.raises(ValidationError):
        ManagementSummaryRequest.model_validate(payload)
