import { Providers } from "@/components/Providers";
import { Desk } from "@/components/Desk";
import { getDesk } from "@/lib/data";

export const dynamic = "force-dynamic";

export default async function Page() {
  const desk = await getDesk();
  return (
    <Providers>
      <Desk desk={desk} />
    </Providers>
  );
}
