import pytest
from selenium.webdriver.support.ui import WebDriverWait

from pages.map_page import MapPage
from pages.right_panel_page import RightPanelPage
from pages.sidebar_page import SidebarPage


@pytest.mark.regression
class TestSidebarAndSearch:
    def test_city_search_selects_moscow_and_updates_data(self, app_ready):
        sidebar = SidebarPage(app_ready)
        map_page = MapPage(app_ready)
        right_panel = RightPanelPage(app_ready)
        map_page.wait_map_ready()

        sidebar.search_city("Москва")
        selected = sidebar.select_first_city_result()
        assert "Москва" in selected

        WebDriverWait(app_ready, 20).until(
            lambda d: (c := right_panel.get_coords()) is not None
            and 55.3 <= c[0] <= 56.2
            and 37.2 <= c[1] <= 38.0
        )
        WebDriverWait(app_ready, 15).until(
            lambda d: (center := map_page.get_map_center()) is not None
            and 55.0 <= center["lat"] <= 56.5
            and 36.5 <= center["lng"] <= 38.5
        )

    def test_city_search_nonexistent_shows_empty_and_escape_closes(self, app_ready):
        sidebar = SidebarPage(app_ready)
        sidebar.search_city("НесуществующийГородXYZ999")
        WebDriverWait(app_ready, 15).until(lambda d: sidebar.is_city_empty_state_visible())
        sidebar.close_city_dropdown_with_escape()
        assert not sidebar.is_visible(sidebar.by_testid("city-search-dropdown"))

    def test_view_mode_switcher(self, app_ready):
        sidebar = SidebarPage(app_ready)
        for mode in ("numeric", "color", "combo"):
            sidebar.set_view_mode(mode)
            assert sidebar.get_active_view_mode() == mode

    def test_day_cards_and_forecast_badge(self, app_ready):
        sidebar = SidebarPage(app_ready)

        # Прошлый день (первый в 11-дневном окне) не должен показывать бейдж "Прогноз"
        past_card = sidebar.get_day_cards()[0]
        sidebar.safe_click(past_card)
        assert not sidebar.is_forecast_badge_visible()

        sidebar.select_first_forecast_day()
        assert sidebar.is_forecast_badge_visible()

        sidebar.click_select_current_time()
        today_el = sidebar.wait_present(sidebar.TODAY_CARD)
        assert today_el.get_attribute("data-is-current") == "true"

    def test_time_slots_switch_and_sync_with_right_panel(self, app_ready):
        sidebar = SidebarPage(app_ready)
        right_panel = RightPanelPage(app_ready)

        buttons = sidebar.get_time_buttons()
        assert len(buttons) >= 2

        target_label = sidebar.select_time_by_index(0)
        assert sidebar.get_active_time_label() == target_label
        WebDriverWait(app_ready, 10).until(
            lambda d: target_label in " ".join(right_panel.get_meta_texts())
        )

    def test_geolocation_button_with_granted_coordinates(self, app_ready, base_url):
        sidebar = SidebarPage(app_ready)
        right_panel = RightPanelPage(app_ready)

        try:
            app_ready.execute_cdp_cmd(
                "Browser.setPermission",
                {
                    "origin": base_url,
                    "permission": {"name": "geolocation"},
                    "setting": "granted",
                },
            )
            app_ready.execute_cdp_cmd(
                "Emulation.setGeolocationOverride",
                {"latitude": 59.9386, "longitude": 30.3141, "accuracy": 50},
            )
        except Exception:
            pytest.skip("CDP геолокация недоступна в этом режиме драйвера")

        sidebar.click_locate_me()
        WebDriverWait(app_ready, 20).until(
            lambda d: (c := right_panel.get_coords()) is not None
            and 59.5 <= c[0] <= 60.4
            and 29.8 <= c[1] <= 30.8
        )
