import Image from "next/image";
import Link from "next/link";

export default function AuthBrand({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className={compact ? "mb-8 flex items-center justify-center gap-2.5 font-title text-[26px] font-semibold tracking-tight text-ui-text sm:mb-9" : "mb-8 flex items-center justify-center gap-2.5 font-title text-3xl font-semibold tracking-tight text-ui-text"}>
      <Image src="/logos/Onetto logo purple.svg" alt="" width={compact ? 36 : 42} height={compact ? 36 : 42} unoptimized />
      Onetto
    </Link>
  );
}
