"use client";

/**
 * Хлебные крошки админки: раздел → страница, по-русски (B-221).
 * Раньше на экранах стоял только «← Админ», а в аудите — английский путь
 * «Главная / admin / em captions».
 */
import Link from "next/link";

export type Breadcrumb = { label: string; href?: string };

export function AdminBreadcrumbs({ items }: { items: Breadcrumb[] }) {
  const trail: Breadcrumb[] = [
    { label: "Главная", href: "/" },
    { label: "Администрирование", href: "/admin" },
    ...items,
  ];

  return (
    <nav aria-label="Хлебные крошки" className="text-xs text-[var(--muted)]">
      <ol className="flex flex-wrap items-center gap-1">
        {trail.map((item, index) => {
          const last = index === trail.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-1">
              {index > 0 ? <span aria-hidden="true">/</span> : null}
              {item.href && !last ? (
                <Link href={item.href} className="hover:text-[var(--primary)] hover:underline">
                  {item.label}
                </Link>
              ) : (
                <span aria-current={last ? "page" : undefined} className={last ? "font-semibold text-[var(--text)]" : ""}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
