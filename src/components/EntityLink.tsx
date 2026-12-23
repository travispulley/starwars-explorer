import type { Ref } from "@/lib/entity";
import { hrefFor, useLinkHandler } from "@/lib/url-state";

interface EntityLinkProps extends Omit<React.ComponentProps<"a">, "href" | "onClick"> {
  to: Ref;
}

/** A link that opens a record. A real link, so it can be opened in a new tab or copied. */
export function EntityLink({ to, ...props }: EntityLinkProps) {
  const onClick = useLinkHandler({ detail: to });
  return <a href={hrefFor({ detail: to })} onClick={onClick} {...props} />;
}
