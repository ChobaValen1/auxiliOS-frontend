-- IKE descuenta el radio cubierto (Valentin, 01/12/2026: «Todos los pendientes de IKE»).
-- Se cambia el registro vigente de IKE (desde 01/09/2026), así todos los servicios sin facturar
-- se recotizan con el descuento (50 km con radio 10 → 40 km). Las facturas emitidas no cambian.
update public.company_billing_settings
   set covered_radius_mode = 'deduct', updated_at = now()
 where company_id = 'a3533d14-b244-46ec-be6d-98562c7d809f'
   and covered_radius_mode <> 'deduct';
