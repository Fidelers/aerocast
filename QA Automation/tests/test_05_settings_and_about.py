import pytest

from pages.dynamics_modal_page import DynamicsModalPage
from pages.modals_page import AboutModalPage, SettingsModalPage
from pages.right_panel_page import RightPanelPage
from pages.sidebar_page import SidebarPage


@pytest.mark.regression
class TestSettingsAndAbout:
    def test_about_modal_content_and_close_variants(self, app_ready):
        sidebar = SidebarPage(app_ready)
        about = AboutModalPage(app_ready)

        sidebar.open_about()
        assert about.is_open()
        assert about.get_pollutant_cards_count() == 6
        assert about.get_aqi_scale_items_count() == 6
        about.close_by_button()
        assert not about.is_open()

        sidebar.open_about()
        assert about.is_open()
        about.close_by_overlay()
        assert not about.is_open()

        sidebar.open_about()
        assert about.is_open()
        about.press_escape()
        about.wait_invisible(about.by_testid("modal-overlay"))
        assert not about.is_open()

    def test_settings_theme_toggle_persists(self, app_ready):
        sidebar = SidebarPage(app_ready)
        settings = SettingsModalPage(app_ready)

        sidebar.open_settings()
        assert settings.is_open()

        initial_dark = settings.is_dark_theme()
        settings.toggle_theme()
        assert settings.is_dark_theme() is (not initial_dark)
        settings.close_by_button()

        app_ready.refresh()
        sidebar.wait_visible(sidebar.by_testid("sidebar"))
        assert settings.is_dark_theme() is (not initial_dark)

    def test_settings_colorblind_types_and_palette_preview(self, app_ready):
        sidebar = SidebarPage(app_ready)
        settings = SettingsModalPage(app_ready)

        sidebar.open_settings()
        assert not settings.is_colorblind_enabled()
        assert "стандартная" in settings.get_preview_badge_text().lower()

        settings.toggle_colorblind()
        assert settings.is_colorblind_enabled()
        assert settings.is_visible(settings.by_testid("settings-colorblind-types"))

        palettes_seen = set()
        for cb_type in settings.COLORBLIND_TYPES:
            settings.select_colorblind_type(cb_type)
            assert settings.get_html_attr("data-colorblind-type") == cb_type
            assert "режим доступности:" in settings.get_preview_badge_text().lower()
            palettes_seen.add(tuple(settings.get_palette_chips_colors()))

        assert len(palettes_seen) == 4
        settings.close_by_overlay()

    def test_settings_mascot_mode_switches_sidebar_trigger(self, app_ready):
        sidebar = SidebarPage(app_ready)
        settings = SettingsModalPage(app_ready)

        assert sidebar.is_visible(sidebar.by_testid("sidebar-mascot-container"))

        sidebar.open_settings()
        settings.set_mascot_mode("button")
        settings.press_escape()
        settings.wait_invisible(settings.by_testid("settings-modal-overlay"))

        assert sidebar.is_visible(sidebar.by_testid("open-ai-chat-btn"))
        assert not sidebar.is_visible(sidebar.by_testid("sidebar-mascot-container"))

        sidebar.open_settings()
        settings.set_mascot_mode("mascot")
        settings.close_by_button()
        assert sidebar.is_visible(sidebar.by_testid("sidebar-mascot-container"))

    def test_colorblind_and_mascot_mode_persist_and_propagate_to_dynamics(self, app_ready):
        sidebar = SidebarPage(app_ready)
        settings = SettingsModalPage(app_ready)
        right_panel = RightPanelPage(app_ready)
        dynamics = DynamicsModalPage(app_ready)

        sidebar.open_settings()
        settings.toggle_colorblind()
        settings.select_colorblind_type("deuteranopia")
        settings.set_mascot_mode("button")
        settings.close_by_button()

        app_ready.refresh()
        sidebar.wait_visible(sidebar.by_testid("sidebar"))

        assert settings.is_colorblind_enabled()
        assert settings.get_html_attr("data-colorblind-type") == "deuteranopia"
        assert sidebar.is_visible(sidebar.by_testid("open-ai-chat-btn"))

        right_panel.open_dynamics_modal()
        assert dynamics.is_open()
        assert dynamics.get_modal_colorblind_attr() == "true"
        dynamics.close_by_button()
