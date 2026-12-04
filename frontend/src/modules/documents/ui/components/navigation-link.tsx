import { cloneElement, type ReactElement, type ReactNode } from "react";
import { cn } from "@/shared/lib/utils";
import { buttonVariants } from "@/shared/ui/button";

type NavigationLinkProps = {
  link: ReactElement;
  children: ReactNode;
  className?: string;
};

function NavigationLink({ link, children, className }: NavigationLinkProps) {
  const styledLink = link as ReactElement<{ className?: string }>;

  return cloneElement(
    styledLink,
    {
      className: cn(
        buttonVariants({ variant: "text", size: "s" }),
        "gap-2",
        className,
        styledLink.props.className,
      ),
    },
    children,
  );
}

export { NavigationLink };
