-- Etapa 5: peticiones respondidas con testimonio opcional (solo lo escribe quien hizo la petición)
alter table public.peticiones add column if not exists respondida_en timestamptz;
alter table public.peticiones add column if not exists testimonio text check (testimonio is null or char_length(testimonio) <= 400);

create or replace view public.peticiones_publicas as
 SELECT p.id, p.congregacion_id, p.titulo, p.descripcion, p.anonima, p.estado, p.creada_en, p.duracion_dias, p.aprobada_en, p.expira_en,
    CASE WHEN p.anonima THEN NULL::uuid ELSE p.autor_id END AS autor_id,
    CASE WHEN p.anonima THEN NULL::text ELSE pf.nombre END AS autor_nombre,
    (( SELECT count(*) FROM peticion_oraciones o WHERE o.peticion_id = p.id))::integer AS oraciones,
    (EXISTS ( SELECT 1 FROM peticion_oraciones o WHERE o.peticion_id = p.id AND o.usuario_id = auth.uid())) AS yo_oro,
    p.fijado_en, p.respondida_en, p.testimonio
   FROM peticiones p
     JOIN perfiles pf ON pf.id = p.autor_id
  WHERE p.congregacion_id = mi_congregacion() AND p.eliminado_en IS NULL AND (p.estado = 'publicado'::estado_contenido AND p.expira_en > now() OR (p.estado = ANY (ARRAY['pendiente'::estado_contenido, 'rechazado'::estado_contenido])) AND (p.autor_id = auth.uid() OR es_moderador()));

create or replace function public.proteger_peticion()
 returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare yo rol_usuario := mi_rol(); es_autor boolean := (auth.uid() = old.autor_id);
begin
  if auth.uid() is null or es_super_admin() then return new; end if;
  if (new.autor_id, new.congregacion_id, new.creada_en) is distinct from (old.autor_id, old.congregacion_id, old.creada_en) then
    raise exception 'Campos inmutables';
  end if;
  if old.eliminado_en is not null then raise exception 'La petición ya fue eliminada'; end if;

  -- Eliminar (borrado lógico): admin o autor.
  if new.eliminado_en is not null then
    if yo = 'admin' or es_autor then return new; end if;
    raise exception 'No puedes eliminar esta petición';
  end if;

  -- Moderar (cambiar estado): admin o líder.
  if new.estado <> old.estado and yo not in ('admin', 'lider') then
    raise exception 'Solo un líder o administrador puede aprobar o rechazar';
  end if;

  -- Marcar como respondida: el autor, un líder o un administrador, y solo si está publicada.
  if (new.respondida_en, new.testimonio) is distinct from (old.respondida_en, old.testimonio) then
    if old.estado <> 'publicado' then raise exception 'Solo una petición publicada puede marcarse como respondida'; end if;
    if not (es_autor or yo in ('admin', 'lider')) then raise exception 'No puedes marcar esta petición'; end if;
    -- El testimonio es palabra de quien pidió la oración.
    if new.testimonio is distinct from old.testimonio and not es_autor then
      raise exception 'Solo quien escribió la petición puede agregar el testimonio';
    end if;
  end if;

  -- Editar contenido: admin siempre; líder y autor solo si está pendiente.
  if (new.titulo, new.descripcion, new.duracion_dias, new.anonima) is distinct from (old.titulo, old.descripcion, old.duracion_dias, old.anonima) then
    if yo <> 'admin' and not (old.estado = 'pendiente' and (yo = 'lider' or es_autor)) then
      raise exception 'No puedes editar esta petición';
    end if;
  end if;
  -- El anonimato solo lo cambia quien la escribió.
  if new.anonima <> old.anonima and not es_autor then
    raise exception 'Solo el autor puede cambiar el anonimato';
  end if;
  return new;
end $function$;
