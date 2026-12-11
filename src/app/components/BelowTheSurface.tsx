import type { CSSProperties } from "react";

import { readsFallbackImage } from "@/engine/feature-art";
import { formatUpdatedAt } from "@/lib/date";
import type { Profile } from "#lib/profile";

type BelowTheSurfaceProps = {
  profile: Profile | null;
};

/** Stagger slot for the rise-in when the window opens (see .home-window__rise). */
function rise(index: number): CSSProperties {
  return { "--rise": index } as CSSProperties;
}

/** Open-Meteo conditions come title-cased ("Mainly Clear"); set them in-line. */
function inline(condition: string): string {
  return condition.toLowerCase();
}

/**
 * The readings behind the daily note, shown inside the homepage window when
 * it opens. A signal that's missing (no track, no reads, no weather) drops its
 * row; with no profile at all only the intro shows.
 */
export default function BelowTheSurface({ profile }: BelowTheSurfaceProps) {
  const weather = profile?.weather;
  const track = profile?.spotify?.track;
  const reads = profile?.reading?.articles.slice(0, 3) ?? [];
  const updatedAt =
    weather?.lastUpdated ??
    profile?.reading?.lastUpdated ??
    profile?.spotify?.lastUpdated;

  let slot = 1;

  return (
    <>
      <p className="home-window__intro home-window__rise" style={rise(slot++)}>
        The note under this window writes itself. Every hour it takes three
        readings: the weather here, the last thing I played, and what I&rsquo;ve
        been reading. AI turns them into a line, in my voice.
      </p>

      {weather && (
        <section
          className="home-window__signal home-window__rise"
          style={rise(slot++)}
          aria-labelledby="below-weather"
        >
          <h3 id="below-weather" className="home-window__label">
            Weather
          </h3>
          <div>
            <p className="home-window__value">
              {Math.round(weather.temperature)}&deg;,{" "}
              {inline(weather.condition)}
            </p>
            <p className="home-window__meta">
              {weather.city} &middot; {Math.round(weather.temperature_low)}
              &ndash;{Math.round(weather.temperature_high)}&deg; today &middot;
              humidity {weather.mean_humidity}% &middot;{" "}
              {weather.precipitation_prob}% rain
            </p>
          </div>
        </section>
      )}

      {track && (
        <section
          className="home-window__signal home-window__rise"
          style={rise(slot++)}
          aria-labelledby="below-playing"
        >
          <h3 id="below-playing" className="home-window__label">
            Playing
          </h3>
          <div className="home-window__track">
            {track.coverUrl && (
              <img
                src={track.coverUrl}
                alt=""
                loading="lazy"
                className="home-window__cover"
              />
            )}
            <div className="home-window__track-copy">
              <p className="home-window__track-title">{track.title}</p>
              <p className="home-window__meta">{track.artist}</p>
              {track.trackUrl && (
                <a
                  href={track.trackUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="home-window__out"
                >
                  Listen on Spotify &rarr;
                </a>
              )}
            </div>
          </div>
        </section>
      )}

      {reads.length > 0 && (
        <section
          className="home-window__signal home-window__rise"
          style={rise(slot++)}
          aria-labelledby="below-reading"
        >
          <h3 id="below-reading" className="home-window__label">
            Reading
          </h3>
          <ul className="home-window__reads">
            {reads.map((article) => (
              <li key={article.url || `${article.date}-${article.title}`}>
                <a
                  href={article.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="home-window__read"
                >
                  <img
                    src={
                      article.imageUrl ||
                      readsFallbackImage(article.url || article.title)
                    }
                    alt=""
                    loading="lazy"
                    className="home-window__read-thumb"
                  />
                  <span className="home-window__read-copy">
                    <span className="home-window__read-title">
                      {article.title}
                    </span>
                    {article.source && (
                      <span className="home-window__meta">
                        {article.source}
                      </span>
                    )}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {updatedAt && (
        <p
          className="home-window__meta home-window__updated home-window__rise"
          style={rise(slot++)}
        >
          Updated hourly &middot; last reading {formatUpdatedAt(updatedAt)}
        </p>
      )}
    </>
  );
}
