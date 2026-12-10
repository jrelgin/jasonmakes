import Image from "next/image";

type FeatureImageProps = {
  src: string;
  alt: string;
  aspect?: "wide" | "video" | "natural";
  sizes?: string;
};

const ASPECT_CLASS: Record<"wide" | "video", string> = {
  wide: "aspect-[1200/630]",
  video: "aspect-video",
};

/**
 * FeatureImage — the rounded, bordered hero image that follows the header on
 * every detail page. `wide` matches the generated 1200×630 feature art; `video`
 * is used for case studies with a 16:9 hero. `natural` keeps the image's own
 * shape (no fixed slot, no cropping), capped in height and centered, for
 * uploaded hero images such as screenshots that aren't wide.
 */
export default function FeatureImage({
  src,
  alt,
  aspect = "wide",
  sizes = "(max-width: 768px) 100vw, 896px",
}: FeatureImageProps) {
  if (aspect === "natural") {
    return (
      <div className="u-rise u-rise-1 mt-10 flex justify-center">
        <Image
          src={src}
          alt={alt}
          width={0}
          height={0}
          priority
          sizes={sizes}
          style={{ width: "auto", height: "auto" }}
          className="max-h-[36rem] max-w-full rounded-[6px] border border-[var(--u-panel-border)]"
        />
      </div>
    );
  }

  return (
    <div
      className={`u-rise u-rise-1 relative mt-10 ${ASPECT_CLASS[aspect]} overflow-hidden rounded-[6px] border border-[var(--u-panel-border)]`}
    >
      <Image
        src={src}
        alt={alt}
        fill
        priority
        sizes={sizes}
        className="object-cover"
      />
    </div>
  );
}
