from pathlib import Path

import pytest

from app.config import REPO_ROOT, Settings


def test_settings_load_backend_env_from_root_and_backend(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    assert Settings.model_config["env_file"] == (REPO_ROOT / "backend" / ".env", ".env")
    backend = tmp_path / "backend"
    backend.mkdir()
    env_file = backend / ".env"
    env_file.write_text("ANTHROPIC_API_KEY=backend-key\n")
    monkeypatch.setitem(Settings.model_config, "env_file", (env_file, ".env"))
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    for cwd in (tmp_path, backend):
        monkeypatch.chdir(cwd)
        key = Settings().anthropic_api_key
        assert key is not None and key.get_secret_value() == "backend-key"

    monkeypatch.chdir(tmp_path)
    (tmp_path / ".env").write_text("ANTHROPIC_API_KEY=root-key\n")
    key = Settings().anthropic_api_key
    assert key is not None and key.get_secret_value() == "root-key"
    monkeypatch.setenv("ANTHROPIC_API_KEY", "environment-key")
    key = Settings().anthropic_api_key
    assert key is not None and key.get_secret_value() == "environment-key"
