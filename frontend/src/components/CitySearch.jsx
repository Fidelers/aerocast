import { useState, useEffect, useRef } from 'react';

export default function CitySearch({ onLocationSelect, onCitySelect }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedCity, setSelectedCity] = useState(null);

  const containerRef = useRef(null);
  const isSelectingRef = useRef(false);

  useEffect(() => {
    const handleMouseDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, []);

  useEffect(() => {
    if (isSelectingRef.current) {
      isSelectingRef.current = false;
      return;
    }

    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setResults([]);
      setIsOpen(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const apiBase = import.meta.env.VITE_API_URL !== undefined ? import.meta.env.VITE_API_URL : '';
        const response = await fetch(`${apiBase}/api/search?q=${encodeURIComponent(trimmed)}`);
        if (cancelled) return;
        if (!response.ok) {
          setResults([]);
          setIsOpen(true);
          return;
        }
        const data = await response.json();
        if (cancelled) return;
        setResults(Array.isArray(data) ? data : []);
        setIsOpen(true);
      } catch {
        if (cancelled) return;
        setResults([]);
        setIsOpen(true);
      }
    }, 500);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  const handleInputChange = (e) => {
    isSelectingRef.current = false;
    setQuery(e.target.value);
    setSelectedCity(null);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
    } else if (e.key === 'Enter') {
      if (selectedCity) {
        e.preventDefault();
        setIsOpen(false);
        if (typeof onLocationSelect === 'function') {
          onLocationSelect(selectedCity);
        }
        if (typeof onCitySelect === 'function') {
          onCitySelect(selectedCity);
        }
      }
    }
  };

  const handleItemClick = (item) => {
    isSelectingRef.current = true;
    const cityName = item.name || item.display_name;
    setQuery(cityName);
    setIsOpen(false);
    setResults([]);

    const locationPayload = {
      ...item,
      lat: item.latitude !== undefined ? item.latitude : item.lat,
      lon: item.longitude !== undefined ? item.longitude : item.lon,
      name: item.name || item.display_name
    };

    setSelectedCity(locationPayload);

    if (typeof onLocationSelect === 'function') {
      onLocationSelect(locationPayload);
    }
    if (typeof onCitySelect === 'function') {
      onCitySelect(locationPayload);
    }
  };

  return (
    <div className="city-search" ref={containerRef}>
      <h2 className="city-search__title">Поиск города</h2>
      <label htmlFor="city-search" className="city-search__label">
        Поиск города
      </label>
      <input
        id="city-search"
        data-testid="city-search-input"
        className="city-search__input"
        type="search"
        placeholder="Город"
        value={query}
        onChange={handleInputChange}
        onKeyDown={handleKeyDown}
        autoComplete="off"
      />
      {isOpen && (
        <div className="city-search__dropdown" data-testid="city-search-dropdown">
          {results.length > 0 ? (
            <ul className="city-search__list">
              {results.map((item, index) => (
                <li
                  key={item.id ?? `${item.latitude ?? item.lat ?? ''}-${item.longitude ?? item.lon ?? ''}-${index}`}
                  className="city-search__item"
                >
                  <button
                    type="button"
                    className="city-search__item-btn"
                    data-testid="city-search-item"
                    onClick={() => handleItemClick(item)}
                  >
                    {item.display_name}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <div className="city-search__empty" data-testid="city-search-empty">Город не найден</div>
          )}
        </div>
      )}
    </div>
  );
}
