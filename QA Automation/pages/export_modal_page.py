from pathlib import Path
from selenium.webdriver.support.ui import WebDriverWait

from pages.base_page import BasePage


class ExportModalPage(BasePage):
    """Page Object для модального окна экспорта аналитики (CSV, JSON, PNG)."""

    def is_open(self) -> bool:
        return self.is_visible(self.by_testid("export-modal-overlay"))

    def close_by_button(self):
        self.click_testid("export-modal-close-btn")
        self.wait_invisible(self.by_testid("export-modal-overlay"))

    def select_scope(self, scope: str):
        """scope: 'as-configured' | 'selection-only' | 'all-raw' | 'selected-day'"""
        el = self.wait_present(self.by_testid(f"scope-{scope}"))
        self.driver.execute_script("arguments[0].click();", el)

    def is_selection_only_disabled(self) -> bool:
        return not self.wait_present(self.by_testid("scope-selection-only")).is_enabled()

    def select_metric_mode(self, mode: str):
        """mode: 'all' | 'active' | 'custom'"""
        el = self.wait_present(self.by_testid(f"metric-mode-{mode}"))
        self.driver.execute_script("arguments[0].click();", el)

    def toggle_custom_metric(self, metric_key: str):
        el = self.wait_present(self.by_testid(f"checkbox-metric-{metric_key}"))
        self.driver.execute_script("arguments[0].click();", el)

    def is_custom_metric_checked(self, metric_key: str) -> bool:
        return self.wait_present(self.by_testid(f"checkbox-metric-{metric_key}")).is_selected()

    def select_format(self, fmt: str):
        """fmt: 'csv' | 'json' | 'png'"""
        self.click_testid(f"format-btn-{fmt}")

    def toggle_include_stats(self):
        el = self.wait_present(self.by_testid("include-stats-checkbox"))
        self.driver.execute_script("arguments[0].click();", el)

    def toggle_include_meta(self):
        el = self.wait_present(self.by_testid("include-meta-checkbox"))
        self.driver.execute_script("arguments[0].click();", el)

    def get_preview_count_text(self) -> str:
        return self.wait_visible(self.by_testid("preview-count-badge")).text.strip()

    def get_json_preview_text(self) -> str:
        return self.wait_visible(self.by_testid("json-preview-code")).text

    def click_copy_and_wait_success(self) -> str:
        self.click_testid("copy-to-clipboard-btn")
        badge = self.wait_visible(self.by_testid("copy-success-badge"), timeout=10)
        return badge.text.strip()

    def click_download_and_wait_file(self, downloads_dir: Path, expected_ext: str) -> Path:
        existing = {p.name for p in downloads_dir.iterdir() if p.is_file()}
        self.click_testid("download-export-btn")

        def _find_finished(d):
            for p in downloads_dir.iterdir():
                if (
                    p.is_file()
                    and p.name not in existing
                    and p.suffix.lower() == f".{expected_ext}"
                    and not p.name.endswith(".crdownload")
                    and p.stat().st_size > 0
                ):
                    return p
            return False

        return WebDriverWait(self.driver, 20).until(_find_finished)
