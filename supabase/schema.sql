create extension if not exists btree_gist;

create table if not exists profesionales (
  id uuid primary key default gen_random_uuid(),
  negocio text not null,
  nombre text not null,
  activo boolean not null default true,
  orden int not null default 0,
  creado_en timestamptz not null default now()
);
create index if not exists profesionales_negocio on profesionales (negocio);

create table if not exists servicios (
  id uuid primary key default gen_random_uuid(),
  negocio text not null,
  nombre text not null,
  duracion int not null check (duracion between 5 and 600),
  precio numeric(12, 2),
  activo boolean not null default true,
  orden int not null default 0,
  creado_en timestamptz not null default now()
);
create index if not exists servicios_negocio on servicios (negocio);

create table if not exists horarios (
  id uuid primary key default gen_random_uuid(),
  negocio text not null,
  profesional_id uuid not null references profesionales (id) on delete cascade,
  dia smallint not null check (dia between 0 and 6),
  desde time not null,
  hasta time not null,
  check (hasta > desde)
);
create index if not exists horarios_negocio on horarios (negocio, profesional_id);

create table if not exists bloqueos (
  id uuid primary key default gen_random_uuid(),
  negocio text not null,
  profesional_id uuid references profesionales (id) on delete cascade,
  desde timestamptz not null,
  hasta timestamptz not null,
  motivo text,
  creado_en timestamptz not null default now(),
  check (hasta > desde)
);
create index if not exists bloqueos_negocio on bloqueos (negocio, hasta);

create table if not exists clientes (
  id uuid primary key default gen_random_uuid(),
  negocio text not null,
  nombre text not null,
  telefono text not null,
  email text,
  notas text,
  creado_en timestamptz not null default now(),
  unique (negocio, telefono)
);

create table if not exists turnos (
  id uuid primary key default gen_random_uuid(),
  negocio text not null,
  codigo text not null unique,
  cliente_id uuid not null references clientes (id) on delete cascade,
  profesional_id uuid not null references profesionales (id),
  servicio_id uuid not null references servicios (id),
  inicio timestamptz not null,
  fin timestamptz not null,
  estado text not null default 'confirmado' check (estado in ('confirmado', 'completado', 'ausente', 'cancelado')),
  detalle text,
  origen text not null default 'web' check (origen in ('web', 'panel')),
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  check (fin > inicio),
  constraint turnos_sin_superposicion exclude using gist (
    profesional_id with =,
    tstzrange(inicio, fin, '[)') with &&
  ) where (estado <> 'cancelado')
);
create index if not exists turnos_negocio_inicio on turnos (negocio, inicio);
create index if not exists turnos_cliente on turnos (cliente_id);

create table if not exists recordatorios (
  id uuid primary key default gen_random_uuid(),
  negocio text not null,
  turno_id uuid references turnos (id) on delete cascade,
  tipo text not null,
  canal text not null default 'whatsapp' check (canal in ('whatsapp', 'email')),
  destino text not null,
  asunto text,
  mensaje text not null,
  enviar_en timestamptz not null default now(),
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviando', 'enviado', 'fallido', 'cancelado')),
  intentos int not null default 0,
  ultimo_error text,
  tomado_en timestamptz,
  enviado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index if not exists recordatorios_cola on recordatorios (negocio, estado, enviar_en);
create index if not exists recordatorios_turno on recordatorios (turno_id);

create or replace function tomar_recordatorios(p_negocio text, p_limite int default 20)
returns setof recordatorios
language sql
as $$
  update recordatorios r
     set estado = 'enviando', tomado_en = now()
   where r.id in (
     select id from recordatorios
      where negocio = p_negocio
        and (
          (estado = 'pendiente' and enviar_en <= now())
          or (estado = 'enviando' and tomado_en < now() - interval '10 minutes')
        )
      order by enviar_en
      limit p_limite
      for update skip locked
   )
  returning r.*;
$$;

alter table profesionales enable row level security;
alter table servicios enable row level security;
alter table horarios enable row level security;
alter table bloqueos enable row level security;
alter table clientes enable row level security;
alter table turnos enable row level security;
alter table recordatorios enable row level security;
