import pytest

@pytest.fixture
def anyio_backend():
    # The deployed FastAPI service runs on asyncio, not Trio.
    return "asyncio"
