import { encode } from "uqr";

// `text` as a QR code, drawn on the device. Black on white in both themes, so
// any camera reads it.
export default function QrCode({ text }: { text: string }) {
  const { size, data } = encode(text, { ecc: "M", border: 4 });
  const squares = data
    .flatMap((row, y) =>
      row.map((dark, x) => (dark ? `M${x},${y}h1v1h-1z` : ""))
    )
    .join("");

  return (
    <svg
      role="img"
      aria-label="QR code for the invite link"
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className="aspect-square w-full max-w-72 self-center"
    >
      <rect width={size} height={size} fill="#fff" />
      <path fill="#000" d={squares} />
    </svg>
  );
}
