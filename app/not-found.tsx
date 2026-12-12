import Link from "next/link";
import { House, Siren } from "lucide-react";
import { Page } from "@/components/Nav";

export default function NotFound() {
  return (
    <Page title="Not found">
      <section className="notfound">
        <h1 className="display">This page is not here.</h1>
        <p className="lead">The link may be old. If someone needs help right now, start the guide or call 767.</p>
        <div className="btns">
          <Link href="/emergency" className="btn btn-red">
            <span className="btn-text">Someone collapsed</span>
            <span className="btn-ico" aria-hidden>
              <Siren />
            </span>
          </Link>
          <Link href="/" className="btn btn-dark">
            <span className="btn-text">Go to the home screen</span>
            <span className="btn-ico" aria-hidden>
              <House />
            </span>
          </Link>
        </div>
      </section>
    </Page>
  );
}
