import os
import re
import shutil
from datetime import datetime
from pathlib import Path

import pytest
import requests
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.common.by import By

QA_ROOT = Path(__file__).resolve().parent
DOWNLOADS_DIR = QA_ROOT / "downloads"
SCREENSHOTS_DIR = QA_ROOT / "screenshots"


def pytest_addoption(parser):
    parser.addoption(
        "--base-url",
        action="store",
        default=os.environ.get("AEROCAST_BASE_URL", "http://localhost:5173"),
        help="URL уже поднятого стенда AeroCast (по умолчанию http://localhost:5173)",
    )
    parser.addoption(
        "--headed",
        action="store_true",
        default=False,
        help="Запустить Chrome в видимом окне (по умолчанию headless)",
    )
    parser.addoption(
        "--debugger-address",
        action="store",
        default=os.environ.get("CHROME_DEBUGGER_ADDRESS", ""),
        help="Адрес уже запущенного Chrome с --remote-debugging-port, например 127.0.0.1:9222",
    )
    parser.addoption(
        "--window-size",
        action="store",
        default="1440,900",
        help="Размер окна браузера для десктопных тестов (по умолчанию 1440,900)",
    )


@pytest.fixture(scope="session")
def base_url(request):
    return request.config.getoption("--base-url").rstrip("/")


@pytest.fixture(scope="session", autouse=True)
def verify_stand_is_up(base_url):
    """Проверяет перед началом прогона, что стенд AeroCast уже поднят и отвечает."""
    try:
        resp = requests.get(base_url, timeout=8)
        if resp.status_code >= 500:
            pytest.exit(
                f"Стенд {base_url} ответил с ошибкой HTTP {resp.status_code}. "
                "Убедитесь, что frontend и server запущены.",
                returncode=1,
            )
    except requests.RequestException as exc:
        pytest.exit(
            f"Стенд AeroCast недоступен по адресу {base_url} ({exc}). "
            "Запустите приложение (launch.bat / Docker / npm run dev) перед запуском тестов.",
            returncode=1,
        )


@pytest.fixture(scope="session")
def downloads_dir():
    DOWNLOADS_DIR.mkdir(parents=True, exist_ok=True)
    return DOWNLOADS_DIR


def _clear_downloads():
    if DOWNLOADS_DIR.exists():
        for item in DOWNLOADS_DIR.iterdir():
            if item.is_file():
                item.unlink(missing_ok=True)
            elif item.is_dir():
                shutil.rmtree(item, ignore_errors=True)


def _create_chrome_driver(request, downloads_path: Path):
    headed = request.config.getoption("--headed")
    debugger_address = request.config.getoption("--debugger-address").strip()
    window_size = request.config.getoption("--window-size")

    options = Options()
    if debugger_address:
        options.add_experimental_option("debuggerAddress", debugger_address)
    else:
        if not headed:
            options.add_argument("--headless=new")
        options.add_argument(f"--window-size={window_size}")
        options.add_argument("--disable-gpu-sandbox")
        options.add_argument("--enable-webgl")
        options.add_argument("--ignore-gpu-blocklist")
        options.add_argument("--no-sandbox")
        options.add_argument("--disable-dev-shm-usage")
        options.add_argument("--lang=ru-RU")
        options.set_capability("goog:loggingPrefs", {"browser": "ALL"})

        prefs = {
            "download.default_directory": str(downloads_path),
            "download.prompt_for_download": False,
            "download.directory_upgrade": True,
            "safebrowsing.enabled": True,
            "profile.default_content_setting_values.geolocation": 2,
        }
        options.add_experimental_option("prefs", prefs)

    driver = webdriver.Chrome(options=options)
    driver.set_page_load_timeout(30)
    if debugger_address:
        width, height = [int(x) for x in window_size.split(",")]
        driver.set_window_size(width, height)
    return driver


@pytest.fixture(scope="session")
def browser(request, downloads_dir):
    """Сессионный экземпляр Chrome WebDriver для быстрого прогона."""
    driver = _create_chrome_driver(request, downloads_dir)
    yield driver
    if not request.config.getoption("--debugger-address").strip():
        driver.quit()


@pytest.fixture
def driver(browser, request, base_url):
    """Подготавливает чистое состояние браузера перед каждым тестом."""
    _clear_downloads()
    window_size = request.config.getoption("--window-size")
    width, height = [int(x) for x in window_size.split(",")]
    browser.set_window_size(width, height)

    # Блокируем геолокацию по умолчанию, чтобы автоопределение при старте не меняло Новокузнецк
    try:
        browser.execute_cdp_cmd(
            "Browser.setPermission",
            {
                "origin": base_url,
                "permission": {"name": "geolocation"},
                "setting": "denied",
            },
        )
    except Exception:
        pass

    browser.get(base_url)
    browser.execute_script("window.localStorage.clear(); window.sessionStorage.clear();")
    browser.get(base_url)
    yield browser


@pytest.fixture
def app_ready(driver):
    """Дожидается загрузки первичных данных о качестве воздуха и рендера основных панелей."""
    wait = WebDriverWait(driver, 25)
    wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, '[data-testid="sidebar"]')))
    wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, '[data-testid="map-container"] .maplibregl-canvas')))
    wait.until(EC.visibility_of_element_located((By.CSS_SELECTOR, '[data-testid="right-air-panel"]')))
    wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, '[data-testid^="day-card-"]')))
    wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, '[data-testid^="time-btn-"]')))
    return driver


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    outcome = yield
    rep = outcome.get_result()

    if rep.when == "call" and rep.failed:
        driver_inst = item.funcargs.get("browser") or item.funcargs.get("driver")
        if driver_inst is not None:
            SCREENSHOTS_DIR.mkdir(parents=True, exist_ok=True)
            safe_name = re.sub(r"[^a-zA-Z0-9_.-]+", "_", item.nodeid)
            ts = datetime.now().strftime("%Y%m%d_%H%M%S")
            screenshot_path = SCREENSHOTS_DIR / f"{safe_name}_{ts}.png"
            try:
                driver_inst.save_screenshot(str(screenshot_path))
                pytest_html = item.config.pluginmanager.getplugin("html")
                if pytest_html is not None:
                    extras = getattr(rep, "extras", [])
                    extras.append(pytest_html.extras.image(str(screenshot_path)))
                    rep.extras = extras
            except Exception:
                pass
