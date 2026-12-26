import { Link, useRouter, type ErrorComponentProps } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export function LoadError({ reset }: ErrorComponentProps) {
  const router = useRouter();
  return (
    <section className="py-8">
      <h1 className="text-2xl">This page could not be loaded</h1>
      <p className="mt-2 text-sm text-muted-foreground">Your saved knowledge is unchanged.</p>
      <Button className="mt-4" variant="outline" onClick={() => { void router.invalidate(); reset(); }}>Try again</Button>
    </section>
  );
}

export function MissingPage() {
  return (
    <section className="py-8">
      <h1 className="text-2xl">Nothing found here</h1>
      <Link to="/knowledge" className="mt-4 inline-block text-sm text-primary underline">Back to knowledge</Link>
    </section>
  );
}
