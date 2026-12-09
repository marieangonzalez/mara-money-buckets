set local lock_timeout = '5s';

create function public.protect_money_calendar_format()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  calendar_format boolean := new.data -> 'version' is not distinct from '2'::jsonb;
begin
  if tg_op = 'UPDATE' and not calendar_format then
    -- Include calendars already saved as v1 by an earlier preview.
    if old.data -> 'version' = '2'::jsonb
       or coalesce(old.data -> 'bills', '[]'::jsonb) <> '[]'::jsonb
       or coalesce(old.data -> 'billHistory', '[]'::jsonb) <> '[]'::jsonb then
      raise exception using errcode = '23514',
        message = 'Actualiza la aplicación para guardar cambios en una cuenta con calendario.';
    end if;
  end if;

  if calendar_format and (
    jsonb_typeof(new.data -> 'bills') is distinct from 'array'
    or jsonb_typeof(new.data -> 'billHistory') is distinct from 'array'
  ) then
    raise exception using errcode = '23514',
      message = 'El formato del calendario requiere responsabilidades e historial.';
  end if;
  return new;
end;
$$;

revoke execute on function public.protect_money_calendar_format() from public, anon, authenticated;

create trigger protect_money_calendar_format
before insert or update of data on public.mara_money_data
for each row execute function public.protect_money_calendar_format();
