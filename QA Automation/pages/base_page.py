from selenium.common.exceptions import (
    ElementClickInterceptedException,
    StaleElementReferenceException,
    TimeoutException,
)
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait


class BasePage:
    """Базовый класс Page Object с надёжными ожиданиями и безопасными кликами."""

    def __init__(self, driver, timeout: int = 15):
        self.driver = driver
        self.timeout = timeout

    def by_testid(self, testid: str):
        return (By.CSS_SELECTOR, f'[data-testid="{testid}"]')

    def wait_visible(self, locator, timeout: int | None = None):
        return WebDriverWait(self.driver, timeout or self.timeout).until(
            EC.visibility_of_element_located(locator)
        )

    def wait_present(self, locator, timeout: int | None = None):
        return WebDriverWait(self.driver, timeout or self.timeout).until(
            EC.presence_of_element_located(locator)
        )

    def wait_clickable(self, locator, timeout: int | None = None):
        return WebDriverWait(self.driver, timeout or self.timeout).until(
            EC.element_to_be_clickable(locator)
        )

    def wait_invisible(self, locator, timeout: int | None = None):
        return WebDriverWait(self.driver, timeout or self.timeout).until(
            EC.invisibility_of_element_located(locator)
        )

    def exists(self, locator) -> bool:
        return len(self.driver.find_elements(*locator)) > 0

    def is_visible(self, locator) -> bool:
        elements = self.driver.find_elements(*locator)
        return any(el.is_displayed() for el in elements)

    def scroll_into_view(self, element):
        self.driver.execute_script(
            "arguments[0].scrollIntoView({block: 'center', inline: 'center'});",
            element,
        )

    def safe_click(self, locator_or_el, timeout: int | None = None):
        """Кликает по элементу с прокруткой и fallback на JS-клик при перекрытии."""
        for _ in range(3):
            try:
                el = (
                    self.wait_clickable(locator_or_el, timeout=timeout)
                    if isinstance(locator_or_el, tuple)
                    else locator_or_el
                )
                self.scroll_into_view(el)
                el.click()
                return el
            except ElementClickInterceptedException:
                el = (
                    self.wait_present(locator_or_el, timeout=timeout)
                    if isinstance(locator_or_el, tuple)
                    else locator_or_el
                )
                self.driver.execute_script("arguments[0].click();", el)
                return el
            except StaleElementReferenceException:
                if not isinstance(locator_or_el, tuple):
                    raise
        raise TimeoutException(f"Не удалось кликнуть по элементу: {locator_or_el}")

    def click_testid(self, testid: str, timeout: int | None = None):
        return self.safe_click(self.by_testid(testid), timeout=timeout)

    def type_text(self, locator, text: str, clear: bool = True):
        el = self.wait_visible(locator)
        self.scroll_into_view(el)
        if clear:
            el.click()
            el.send_keys(Keys.CONTROL, "a")
            el.send_keys(Keys.BACKSPACE)
        el.send_keys(text)
        return el

    def press_escape(self):
        ActionChains(self.driver).send_keys(Keys.ESCAPE).perform()

    def get_html_attr(self, attr: str) -> str | None:
        return self.driver.execute_script(
            "return document.documentElement.getAttribute(arguments[0]);", attr
        )

    def get_local_storage(self, key: str) -> str | None:
        return self.driver.execute_script(
            "return window.localStorage.getItem(arguments[0]);", key
        )
