import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import MapIcon from '../assets/icons/map.svg';
import SatelliteIcon from '../assets/icons/satellite.svg';
import '../styles/LayerSwitcher.css';

export default function LayerSwitcher({ activeLayer = 'osm', onLayerChange, targetContainer = null }) {
  const [isOpen, setIsOpen] = useState(false);
  const [mountNode, setMountNode] = useState(targetContainer || null);
  const containerRef = useRef(null);

  useEffect(() => {
    if (targetContainer) {
      setMountNode(targetContainer);
      return;
    }

    const findTarget = () => {
      // Ищем блок контролов карты MapLibre (в верхнем правом углу, где кнопки масштаба и компаса)
      const el = document.querySelector('.map-container .maplibregl-ctrl-top-right');
      if (el) {
        setMountNode(el);
        return true;
      }
      return false;
    };

    if (!findTarget()) {
      const interval = setInterval(() => {
        if (findTarget()) {
          clearInterval(interval);
        }
      }, 50);
      const timer = setTimeout(() => clearInterval(interval), 2000);
      return () => {
        clearInterval(interval);
        clearTimeout(timer);
      };
    }
  }, [targetContainer]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
      }
    };

    const handleMouseDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isOpen]);

  const handleSelectLayer = (layerKey) => {
    if (layerKey !== activeLayer && onLayerChange) {
      onLayerChange(layerKey);
    }
    setIsOpen(false);
  };

  const isSatellite = activeLayer === 'satellite';
  const currentLabel = isSatellite ? 'Спутник' : 'Карта';

  const content = (
    <div className={`layer-switcher ${mountNode ? 'maplibregl-ctrl' : ''}`} ref={containerRef} data-testid="layer-switcher">
      <button
        type="button"
        className="layer-switcher__toggle"
        data-testid="layer-switcher-toggle"
        onClick={() => setIsOpen((prev) => !prev)}
        title={`Слой: ${currentLabel}`}
        aria-label={currentLabel}
        aria-expanded={isOpen}
      >
        <img
          src={isSatellite ? SatelliteIcon : MapIcon}
          className="layer-switcher__icon"
          alt=""
          aria-hidden="true"
        />
        <span className="layer-switcher__label">{currentLabel}</span>
      </button>

      <div
        data-testid="layer-switcher-menu"
        className={`layer-switcher__menu ${
          isOpen ? 'layer-switcher__menu--visible' : ''
        }`}
      >
        <button
          type="button"
          data-testid="layer-option-osm"
          className={`layer-switcher__item ${
            activeLayer === 'osm' ? 'layer-switcher__item--active' : ''
          }`}
          onClick={() => handleSelectLayer('osm')}
        >
          <img
            src={MapIcon}
            className="layer-switcher__icon"
            alt=""
            aria-hidden="true"
          />
          <span>Схема OpenStreetMap</span>
        </button>

        <button
          type="button"
          data-testid="layer-option-satellite"
          className={`layer-switcher__item ${
            activeLayer === 'satellite' ? 'layer-switcher__item--active' : ''
          }`}
          onClick={() => handleSelectLayer('satellite')}
        >
          <img
            src={SatelliteIcon}
            className="layer-switcher__icon"
            alt=""
            aria-hidden="true"
          />
          <span>Снимки ESRI World Imagery</span>
        </button>
      </div>
    </div>
  );

  if (mountNode) {
    return createPortal(content, mountNode);
  }

  return content;
}