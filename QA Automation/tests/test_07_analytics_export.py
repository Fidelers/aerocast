import json
import pytest

from pages.dynamics_modal_page import DynamicsModalPage
from pages.export_modal_page import ExportModalPage
from pages.right_panel_page import RightPanelPage


@pytest.mark.regression
class TestAnalyticsExport:
    def test_export_scopes_metrics_and_previews(self, app_ready):
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)
        export_modal = ExportModalPage(app_ready)

        right_panel.open_dynamics_modal()
        dynamics.open_export_modal()
        assert export_modal.is_open()

        # Без выделения на графике опция "Только выделенный интервал" отключена
        assert export_modal.is_selection_only_disabled()

        # Переключение диапазонов
        export_modal.select_scope("all-raw")
        all_raw_badge = export_modal.get_preview_count_text()
        export_modal.select_scope("selected-day")
        day_badge = export_modal.get_preview_count_text()
        assert all_raw_badge != day_badge

        # Переключение набора показателей + защита от снятия последнего чекбокса
        export_modal.select_metric_mode("custom")
        assert export_modal.is_visible(export_modal.by_testid("export-metric-checkboxes"))
        for key in ("pm2_5", "pm10", "nitrogen_dioxide", "sulphur_dioxide", "ozone", "carbon_monoxide"):
            export_modal.toggle_custom_metric(key)
        # Последний оставшийся (aqi) не должен сниматься
        export_modal.toggle_custom_metric("aqi")
        assert export_modal.is_custom_metric_checked("aqi")

        export_modal.select_metric_mode("active")
        export_modal.select_metric_mode("all")

        # Переключение форматов и проверка предпросмотров
        export_modal.select_format("csv")
        assert export_modal.is_visible(export_modal.by_testid("preview-table"))

        export_modal.select_format("json")
        assert export_modal.is_visible(export_modal.by_testid("json-preview-container"))
        json_preview = export_modal.get_json_preview_text()
        assert "metadata" in json_preview
        assert "items" in json_preview

        # Отключение/включение статистики и метаданных
        export_modal.toggle_include_stats()
        export_modal.toggle_include_meta()
        export_modal.toggle_include_stats()
        export_modal.toggle_include_meta()

        export_modal.select_format("png")
        assert export_modal.is_visible(export_modal.by_testid("png-preview-card"))

        export_modal.close_by_button()
        assert not export_modal.is_open()

    def test_download_csv_json_and_png_files(self, app_ready, downloads_dir):
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)
        export_modal = ExportModalPage(app_ready)

        right_panel.open_dynamics_modal()
        dynamics.open_export_modal()

        # Скачивание CSV
        export_modal.select_format("csv")
        csv_file = export_modal.click_download_and_wait_file(downloads_dir, "csv")
        csv_bytes = csv_file.read_bytes()
        assert csv_bytes.startswith(b"\xef\xbb\xbf")
        assert len(csv_bytes) > 50

        # Скачивание JSON
        export_modal.select_format("json")
        json_file = export_modal.click_download_and_wait_file(downloads_dir, "json")
        parsed = json.loads(json_file.read_text(encoding="utf-8"))
        assert isinstance(parsed, dict)
        assert "metadata" in parsed
        assert len(parsed.get("items", [])) > 0

        # Скачивание PNG
        export_modal.select_format("png")
        png_file = export_modal.click_download_and_wait_file(downloads_dir, "png")
        png_bytes = png_file.read_bytes()
        assert png_bytes.startswith(b"\x89PNG\r\n\x1a\n")
        assert len(png_bytes) > 500

    def test_drag_selection_enables_selection_only_export(self, app_ready):
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)
        export_modal = ExportModalPage(app_ready)

        right_panel.open_dynamics_modal()
        dynamics.drag_select_range_on_main_chart()
        assert dynamics.is_visible(dynamics.by_testid("reset-range-btn"))

        dynamics.open_export_modal()
        assert export_modal.is_open()
        assert not export_modal.is_selection_only_disabled()
        badge = export_modal.get_preview_count_text()
        assert "Точек:" in badge

        export_modal.select_format("json")
        json_preview = export_modal.get_json_preview_text()
        assert "items" in json_preview

    def test_copy_to_clipboard_csv_and_json(self, app_ready, base_url):
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)
        export_modal = ExportModalPage(app_ready)

        try:
            app_ready.execute_cdp_cmd(
                "Browser.grantPermissions",
                {
                    "origin": base_url,
                    "permissions": ["clipboardReadWrite", "clipboardSanitizedWrite"],
                },
            )
        except Exception:
            pytest.skip("CDP clipboard permissions недоступны в этом режиме драйвера")

        right_panel.open_dynamics_modal()
        dynamics.open_export_modal()

        export_modal.select_format("csv")
        badge_csv = export_modal.click_copy_and_wait_success()
        assert "Скопировано" in badge_csv
        clip_csv = app_ready.execute_async_script(
            "const cb = arguments[arguments.length - 1]; "
            "navigator.clipboard.readText().then(t => cb(t)).catch(() => cb(''));"
        )
        assert len(clip_csv) > 20

        export_modal.select_format("json")
        badge_json = export_modal.click_copy_and_wait_success()
        assert "Скопировано" in badge_json
        clip_json = app_ready.execute_async_script(
            "const cb = arguments[arguments.length - 1]; "
            "navigator.clipboard.readText().then(t => cb(t)).catch(() => cb(''));"
        )
        parsed = json.loads(clip_json)
        assert len(parsed.get("items", [])) > 0
