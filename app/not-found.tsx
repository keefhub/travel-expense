import Link from "next/link";

export default function NotFound() {
  return (
    <div className="page">
      <h1 className="page-title">Page not found</h1>
      <p>This address does not match any page in the app.</p>
      <Link href="/" className="btn-primary">
        Back to home
      </Link>
    </div>
  );
}
