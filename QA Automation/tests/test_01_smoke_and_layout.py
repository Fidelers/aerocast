import pytest
from selenium.webdriver.common.by import By

from pages.map_page import MapPage
from pages.right_panel_page import RightPanelPage
from pages.sidebar_page import SidebarPage


@pytest.mark.smoke
class TestSmokeAndLayout:
    def test_initial_app_renders_main_panels(self, app_ready):
        sidebar = SidebarPage(app_ready)
        map_page = MapPage(app_ready)
        right_panel = RightPanelPage(app_ready)

        map_page.wait_map_ready()

        assert "Aerocast" in app_ready.title or len(app_ready.title) > 0
        assert sidebar.is_visible(sidebar.by_testid("sidebar"))
        assert map_page.is_visible(map_page.CANVAS)
        assert right_panel.is_panel_open()

        assert len(sidebar.get_day_cards()) >= 7
        assert len(sidebar.get_time_buttons()) > 0
        assert sidebar.get_active_view_mode() == "combo"

    def test_default_location_and_air_quality_loaded(self, app_ready):
        right_panel = RightPanelPage(app_ready)

        meta = " ".join(right_panel.get_meta_texts())
        assert "Координаты:" in meta
        coords = right_panel.get_coords()
        assert coords is not None
        assert 53.5 <= coords[0] <= 54.0
        assert 86.8 <= coords[1] <= 87.5
        assert "Время:" in meta
        assert "Источник:" in meta

        aqi_num, aqi_label = right_panel.get_aqi_text()
        assert aqi_num != ""
        assert aqi_label != ""
        assert len(app_ready.find_elements(By.CSS_SELECTOR, '[data-testid^="pollutant-tile-"]')) == 6

    def test_no_uncaught_page_errors_on_boot(self, app_ready):
        logs = app_ready.get_log("browser")
        severe = [
            entry["message"]
            for entry in logs
            if entry.get("level") == "SEVERE"
            and "favicon" not in entry.get("message", "").lower()
            and "/api/ai/" not in entry.get("message", "")
        ]
        assert not severe, f"Обнаружены критические ошибки в консоли браузера: {severe}"
