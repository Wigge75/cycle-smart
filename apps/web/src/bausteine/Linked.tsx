/** Text mit einem Link darin, in eckigen Klammern: „Bitte ersetze ihn im [Profil].“ */
export function Linked({ text, href }: { text: string; href: string }) {
  const [before, link, after] = text.split(/[[\]]/);
  return <>{before}<a href={href}>{link}</a>{after}</>;
}
