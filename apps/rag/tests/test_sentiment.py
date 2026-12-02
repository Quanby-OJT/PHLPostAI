import pytest

from app.sentiment import classify_sentiment, parse_sentiment


class FakeClient:
    def __init__(self, reply):
        self.reply = reply
        self.calls = []

    async def complete(self, messages, *, max_tokens=None):
        self.calls.append((messages, max_tokens))
        return self.reply, None


@pytest.mark.asyncio
@pytest.mark.parametrize("label", ["positive", "neutral", "negative"])
async def test_classifies_masked_text_once(label):
    client = FakeClient('{"sentiment":"' + label + '"}')
    result = await classify_sentiment(client, "Call me at 09171234567")
    assert result == label
    assert len(client.calls) == 1
    assert client.calls[0][1] == 16
    transcript = client.calls[0][0][1]["content"]
    assert "09171234567" not in transcript
    assert "[PHONE]" in transcript


def test_rejects_unrecognized_model_output():
    with pytest.raises(ValueError):
        parse_sentiment('{"sentiment":"parcel 123 makes me angry"}')
