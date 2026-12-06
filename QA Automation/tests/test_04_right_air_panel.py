import pytest

from pages.right_panel_page import RightPanelPage


@pytest.mark.regression
class TestRightAirPanel:
    def test_aqi_indicator_recommendation_and_scale_bar(self, app_ready):
        panel = RightPanelPage(app_ready)
        aqi_num, aqi_label = panel.get_aqi_text()
        assert aqi_num != "–"
        assert len(aqi_label) > 0
        assert len(panel.get_recommendation_text()) > 0
        assert panel.get_active_scale_count() == 1

    def test_pin_and_unpin_all_six_pollutant_tiles(self, app_ready):
        panel = RightPanelPage(app_ready)

        seen_titles = set()
        for key in panel.POLLUTANT_KEYS:
            panel.click_pollutant_tile(key)
            assert panel.is_pollutant_pinned(key)
            assert panel.is_general_info_pinned_tag_visible()

            title = panel.get_general_info_title()
            assert len(title) > 0
            seen_titles.add(title)

            # Повторный клик открепляет плитку
            panel.click_pollutant_tile(key)
            assert not panel.is_pollutant_pinned(key)
            panel.wait_general_info_pinned_tag_hidden()

        assert len(seen_titles) == 6

    def test_close_and_reopen_panel_via_fab(self, app_ready):
        panel = RightPanelPage(app_ready)
        assert panel.is_panel_open()

        panel.close_panel()
        assert not panel.is_panel_open()

        panel.reopen_panel_via_fab()
        assert panel.is_panel_open()

    def test_hover_updates_info_unless_tile_is_pinned(self, app_ready):
        panel = RightPanelPage(app_ready)

        # Наведение без фиксации обновляет карточку общей информации
        panel.hover_pollutant_tile("ozone")
        ozone_title = panel.get_general_info_title()
        assert "озон" in ozone_title.lower()

        # Фиксируем PM2.5 — повторное наведение на озон не должно сбить выбор
        panel.click_pollutant_tile("pm2_5")
        assert panel.is_pollutant_pinned("pm2_5")
        pm25_title = panel.get_general_info_title()
        assert "pm2.5" in pm25_title.lower()

        panel.hover_pollutant_tile("ozone")
        assert panel.get_general_info_title() == pm25_title
        assert panel.is_general_info_pinned_tag_visible()
