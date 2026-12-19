export type BeltDimensions = { left: number; right: number; distance: number; thickness: number };

// For an open belt the two external tangents keep their direction at every
// offset. The minimum centre distance exceeds the largest sum of wheel radii.
export function geometry({ left, right, distance, thickness }: BeltDimensions) {
  const a = left / 2,
    b = right / 2;
  const sin = (a - b) / distance;
  const cos = Math.sqrt(1 - sin * sin);
  const angle = Math.asin(sin);
  const length = 2 * distance * cos + Math.PI * (a + b + thickness) + 2 * angle * (a - b);
  const outline = (offset: number) => {
    const r = a + offset,
      s = b + offset;
    const x = r * sin,
      y = r * cos,
      u = distance + s * sin,
      v = s * cos;
    const top = ['M', x, -y, 'L', u, -v].join(' ');
    const bottom = ['L', x, y].join(' ');
    const path = [
      top,
      'A',
      s,
      s,
      0,
      Number(s > r),
      1,
      u,
      v,
      bottom,
      'A',
      r,
      r,
      0,
      Number(r > s),
      1,
      x,
      -y,
      'Z',
    ].join(' ');
    return { x, y, u, v, path, lines: top + ' M ' + u + ' ' + v + ' ' + bottom };
  };
  return {
    a,
    b,
    distance,
    angle,
    length,
    inner: outline(0),
    outer: outline(thickness),
    middle: outline(thickness / 2),
  };
}

export type Geometry = ReturnType<typeof geometry>;

// A DXF polyline's bulge is tan(signed arc sweep / 4). The two closed
// contours use true circular arcs rather than a tessellation of the SVG.
export function serializeDxf({ inner, outer, angle }: Geometry) {
  const data: (number | string)[] = [
    0,
    'SECTION',
    2,
    'HEADER',
    9,
    '$INSUNITS',
    70,
    4,
    0,
    'ENDSEC',
    0,
    'SECTION',
    2,
    'ENTITIES',
  ];
  for (const { x, y, u, v } of [inner, outer]) {
    data.push(0, 'POLYLINE', 8, '0', 66, 1, 70, 1, 10, 0, 20, 0, 30, 0);
    for (const [px, py, bulge] of [
      [x, -y, 0],
      [u, -v, Math.tan((Math.PI - 2 * angle) / 4)],
      [u, v, 0],
      [x, y, Math.tan((Math.PI + 2 * angle) / 4)],
    ]) {
      data.push(0, 'VERTEX', 8, '0', 10, px, 20, py, 30, 0, 42, bulge);
    }
    data.push(0, 'SEQEND', 8, '0');
  }
  data.push(0, 'ENDSEC', 0, 'EOF', '');
  return data.join('\r\n');
}
