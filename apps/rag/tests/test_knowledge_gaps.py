"""KB-3: the gap-embedding route masks questions again and stores nothing."""

from typing import Any

import httpx
import pytest

from app.ingest import get_embeddings_client
from app.main import create_app
from tests.test_ingest import make_token


class FakeEmbeddings:
    model = "test-embedding"

    def __init__(self, fail: bool = False) -> None:
        self.fail = fail
        self.seen: list[str] = []

    async def embed_texts(self, texts: list[str]) -> tuple[list[list[float]], int]:
        if self.fail:
            raise RuntimeError("provider said: How do I renew my Postal ID?")
        self.seen.extend(texts)
        return [[float(index), 1.0] for index, _ in enumerate(texts)], 1


async def post(app, body: dict[str, Any]) -> httpx.Response:
    headers = {"authorization": f"Bearer {make_token()}"}
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://rag") as client:
        return await client.post("/internal/knowledge/gaps/embed", json=body, headers=headers)


@pytest.fixture
def embeddings() -> FakeEmbeddings:
    return FakeEmbeddings()


@pytest.fixture
def app(settings, embeddings):
    application = create_app(settings)
    application.dependency_overrides[get_embeddings_client] = lambda: embeddings
    return application


async def test_returns_one_vector_per_question_in_order(app, embeddings):
    response = await post(app, {"texts": ["How do I renew?", "Where is the office?"]})

    assert response.status_code == 200
    assert response.json() == {
        "embeddingModel": "test-embedding",
        "embeddings": [[0.0, 1.0], [1.0, 1.0]],
    }


async def test_masks_personal_data_again_before_the_provider_sees_it(app, embeddings):
    await post(app, {"texts": ["Email me at juan@example.com about renewal"]})

    assert embeddings.seen == ["Email me at [EMAIL] about renewal"]


async def test_hides_provider_errors(settings):
    application = create_app(settings)
    application.dependency_overrides[get_embeddings_client] = lambda: FakeEmbeddings(fail=True)

    response = await post(application, {"texts": ["How do I renew my Postal ID?"]})

    assert response.status_code == 503
    assert "Postal ID" not in response.text


@pytest.mark.parametrize("texts", [[], ["x"] * 201, ["x" * 2001]])
async def test_rejects_empty_oversized_or_too_long_batches(app, texts):
    assert (await post(app, {"texts": texts})).status_code == 422


async def test_requires_a_service_token(app):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://rag") as client:
        response = await client.post("/internal/knowledge/gaps/embed", json={"texts": ["x"]})

    assert response.status_code == 401
