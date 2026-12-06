import pytest
from selenium.webdriver.support.ui import WebDriverWait

from pages.map_page import MapPage
from pages.right_panel_page import RightPanelPage


@pytest.mark.regression
class TestMapAndLayers:
    def test_zoom_controls_change_zoom(self, app_ready):
        map_page = MapPage(app_ready)
        map_page.wait_map_ready()

        zoom_before = map_page.get_map_zoom()
        zoom_after_in = map_page.click_zoom_in()
        assert zoom_after_in > zoom_before

        zoom_after_out = map_page.click_zoom_out()
        assert zoom_after_out < zoom_after_in

    def test_layer_switcher_persists_across_reload(self, app_ready):
        map_page = MapPage(app_ready)
        map_page.wait_map_ready()

        assert "Карта" in map_page.get_active_layer_label()

        map_page.switch_layer("satellite")
        assert "Спутник" in map_page.get_active_layer_label()
        assert map_page.get_local_storage("aerocast_map_layer") == "satellite"

        app_ready.refresh()
        map_page.wait_map_ready()
        assert "Спутник" in map_page.get_active_layer_label()

        map_page.switch_layer("osm")
        assert "Карта" in map_page.get_active_layer_label()

    def test_map_click_outside_russia_shows_coverage_warning(self, app_ready):
        map_page = MapPage(app_ready)
        right_panel = RightPanelPage(app_ready)
        map_page.wait_map_ready()

        # Точка в Атлантическом океане (вне покрытия РФ)
        map_page.fire_map_click_at(35.0, -40.0)
        warning_text = map_page.wait_coverage_warning()
        assert "не находится в пределах покрытия" in warning_text

        WebDriverWait(app_ready, 20).until(
            lambda d: "35.00" in " ".join(right_panel.get_meta_texts())
        )
        map_page.close_coverage_warning()

    def test_map_click_inside_russia_updates_coords_without_warning(self, app_ready):
        map_page = MapPage(app_ready)
        right_panel = RightPanelPage(app_ready)
        map_page.wait_map_ready()

        # Точка в пределах покрытия РФ (Новосибирск)
        map_page.fire_map_click_at(55.02, 82.93)
        WebDriverWait(app_ready, 20).until(
            lambda d: (c := right_panel.get_coords()) is not None
            and 54.6 <= c[0] <= 55.4
            and 82.5 <= c[1] <= 83.4
        )
        assert not map_page.is_coverage_warning_visible()

    def test_marker_click_reopens_right_panel(self, app_ready):
        map_page = MapPage(app_ready)
        right_panel = RightPanelPage(app_ready)
        map_page.wait_map_ready()

        right_panel.close_panel()
        assert not right_panel.is_panel_open()

        map_page.click_marker()
        assert right_panel.wait_panel_open()
