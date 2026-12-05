import { Link } from "react-router-dom";
import { buttonVariants } from "../components/ui/Button";
export default function NotFoundPage() {
  return (
    <div className="wrap content section">
      <h1>Page not found</h1>
      <p>Choose a section from the navigation or return to the home page.</p>
      <Link className={buttonVariants()} to="/">
        Return home
      </Link>
    </div>
  );
}
