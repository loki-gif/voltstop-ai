import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Schematic } from "./Schematic";

// Seed positions are illustration coordinates only. Never project these onto geographic tiles.
export function RouteMap(props: React.ComponentProps<typeof Schematic>) {
  const element = useRef<HTMLDivElement>(null);
  const [layer] = useState(() => document.createElement("div"));
  useEffect(() => {
    const host = element.current!;
    const map = L.map(host, {
      crs: L.CRS.Simple,
      attributionControl: false,
      zoomControl: false,
      zoomAnimation: false,
      minZoom: 0,
      maxZoom: 2,
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      scrollWheelZoom: false,
      maxBoundsViscosity: 1,
    });
    L.control.zoom({ position: "bottomright" }).addTo(map);
    const pane = map.createPane("schematic");
    pane.style.zIndex = "300";
    pane.append(layer);
    function render() {
      const origin = map.latLngToLayerPoint([0, 0]);
      layer.style.width = host.clientWidth + "px";
      layer.style.transformOrigin = "0 0";
      layer.style.transform =
        "translate(" +
        origin.x +
        "px," +
        origin.y +
        "px) scale(" +
        map.getZoomScale(map.getZoom(), 0) +
        ")";
    }
    function resize() {
      const bounds = L.latLngBounds([-245, 0], [0, host.clientWidth]);
      map.invalidateSize();
      map.setView(bounds.getCenter(), 0);
      map.setMaxBounds(bounds);
      render();
    }
    map.on("viewreset zoom moveend", render);
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(host);
    return () => {
      observer.disconnect();
      map.remove();
    };
  }, [layer]);
  return (
    <div style={{ height: 245, position: "relative", isolation: "isolate" }}>
      <div
        ref={element}
        style={{ height: 245, borderRadius: 16, background: "#182922" }}
      />
      <div
        style={{
          position: "absolute",
          zIndex: 500,
          top: 12,
          left: 12,
          padding: 8,
          fontSize: 11,
          color: "#c9d7cd",
          background: "#101412",
          borderRadius: 8,
          pointerEvents: "none",
        }}
      >
        Seeded route · schematic
      </div>
      {createPortal(<Schematic {...props} embedded />, layer)}
    </div>
  );
}
