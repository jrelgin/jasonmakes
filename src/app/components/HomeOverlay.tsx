import { getLatestWork } from "#lib/data/home";

import DailyProfileOverlay from "./DailyProfileOverlay";
import HomeIntro from "./HomeIntro";
import LatestWork from "./LatestWork";

/**
 * Everything that sits over the homepage art, in reading order: who I am,
 * the latest work, then the daily current as a caption. globals.css places the
 * three per breakpoint ("Homepage overlay").
 */
export default async function HomeOverlay() {
  const latest = await getLatestWork();

  return (
    <div className="home-overlay">
      <div className="home-lead">
        <HomeIntro />
        <LatestWork items={latest} />
      </div>
      <div className="home-current">
        <DailyProfileOverlay />
      </div>
    </div>
  );
}
