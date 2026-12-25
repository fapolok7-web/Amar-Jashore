export interface BBox {
  south: number;
  west: number;
  north: number;
  east: number;
}

export interface Point2D {
  x: number;
  z: number;
}

export class GeoProjection {
  readonly lat0: number;
  readonly lon0: number;
  readonly metersPerDegLat: number;
  readonly metersPerDegLon: number;

  constructor(bbox: BBox) {
    this.lat0 = (bbox.south + bbox.north) / 2;
    this.lon0 = (bbox.west + bbox.east) / 2;

    const latRad = (this.lat0 * Math.PI) / 180;
    // WGS84 local tangent-plane meters per degree
    this.metersPerDegLat =
      111132.954 - 559.822 * Math.cos(2 * latRad) + 1.175 * Math.cos(4 * latRad);
    this.metersPerDegLon =
      111412.84 * Math.cos(latRad) - 93.5 * Math.cos(3 * latRad);
  }

  /** Convert [lat, lon] to Three.js world (x = East, z = South) meters. */
  project(lat: number, lon: number): Point2D {
    return {
      x: (lon - this.lon0) * this.metersPerDegLon,
      z: -(lat - this.lat0) * this.metersPerDegLat,
    };
  }

  /** Convert world (x, z) meters back to [lat, lon]. */
  unproject(x: number, z: number): [number, number] {
    return [
      this.lat0 - z / this.metersPerDegLat,
      this.lon0 + x / this.metersPerDegLon,
    ];
  }

  /** Compute bounding dimensions in meters for the configured bbox. */
  getBoundsMeters(bbox: BBox): { width: number; depth: number } {
    const sw = this.project(bbox.south, bbox.west);
    const ne = this.project(bbox.north, bbox.east);
    return {
      width: Math.abs(ne.x - sw.x),
      depth: Math.abs(sw.z - ne.z),
    };
  }
}
