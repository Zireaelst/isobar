// Live readings from the real stations (WeatherXM, Sensor.Community) inside the market cell.
// Cached at the edge for a minute: both sources update every few minutes at best.
import { SOURCE_CATALOG, fetchLiveReadings } from "../../lib/sources";

export async function GET() {
  try {
    const readings = await fetchLiveReadings();
    return Response.json(
      { cell: SOURCE_CATALOG.cell, fetchedAt: new Date().toISOString(), readings },
      { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=120" } }
    );
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
