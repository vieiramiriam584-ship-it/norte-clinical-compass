import type { ComponentType, ReactNode } from "react";
export const createFileRoute = (_path: string) => (options: { component: ComponentType; head?: unknown }) => ({ options });
export function Link({ to, children, ...props }: { to: string; children?: ReactNode; [key: string]: unknown }) { return <a href={to} {...props}>{children}</a>; }
