/**
 * The CAD page look (MATERIAL_LIBRARY id) for a metal on the site's list, used to
 * recolour the live piece while a metal edit is pending or accepted. Null for no
 * metal or a name not on the list: the piece then keeps its own look.
 */
import { appearanceForAlloy } from '@/components/metal-weight/appearance';
import { metalNamed } from '@/lib/fix-my-cad/request-edit';

export function metalLookFor(name: string | null | undefined): string | null {
  const alloy = metalNamed(name);
  return alloy ? appearanceForAlloy(alloy).id : null;
}
