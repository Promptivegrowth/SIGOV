-- Ronda 7: el número corto del PCI solo se abrevia para códigos con la forma oficial
-- «PCI-AAAA-NNN» (o «PCI NNN»). Un código libre, como el expediente ficticio «R7-VIS07-01»,
-- se muestra completo en avisos y rótulos (antes salía «PCI 1»).
CREATE OR REPLACE FUNCTION public.pci_corto(p_codigo text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case
    when p_codigo ~* '^\s*pci[\s_-]*(\d{4}[\s_-]+)?\d+\s*$'
      then coalesce(nullif(ltrim((regexp_match(p_codigo, '(\d+)\D*$'))[1], '0'), ''), '0')
    else p_codigo
  end
$function$;
