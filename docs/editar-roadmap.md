# Cómo editar la constelación

## Subir una portada

1. Buscá el ID del libro en [books.ts](../src/data/books.ts) o en la tabla del [README](../README.md#books-by-start-year).
2. Guardá la portada vertical como `book-ID.jpg`. Para *Modern C*, que tiene el ID `43`, usá `book-43.jpg`. También sirven `.jpeg`, `.png` y `.webp`. Usá minúsculas y dejá una sola imagen por ID.
3. Subila directamente a [src/assets/Covers](../src/assets/Covers). En GitHub podés abrir esa carpeta y usar **Add file → Upload files**. El sitio toma la portada por su ID al compilar. Si falta la imagen, muestra las iniciales del título.

Ese nombre también te permite reemplazar una portada anterior sin cambiar el catálogo.

## Agregar un libro o cambiar su año

En el arreglo `catalog` de [books.ts](../src/data/books.ts), copiá una entrada y elegí un ID que todavía no esté usado. Conservá el ID de un libro existente cuando corrijas sus datos, porque los rayos usan ese número.

```ts
{
  id: 53,
  title: 'Título del libro',
  author: 'Nombre del autor',
  fields: ['Tema principal'],
  status: 'Not Started',
  progress: 0,
  startDate: '2027',
  rollover: true,
  category: 'Embedded Systems',
},
```

- Para chino usá `Chinese` y para inglés, `English`. Para ingeniería, seguí una categoría que ya figure en [roadmapFields.ts](../src/data/roadmapFields.ts), como `Embedded Systems`, `Electronics` o `Programming`.
- `startDate` acepta un año o una fecha `AAAA-MM-DD`. Usá `''` para dejar el libro sin asignarle año. Así seguirá en el catálogo y en la lista **Undated** del README.
- `rollover: true` hace que un libro pendiente aparezca en el año actual cuando se vence su año planificado. El sitio recalcula esto con la fecha del navegador. Al terminarlo, poné `status: 'Completed'`, `progress: 100` y el año en que lo terminaste en `startDate`.
- Podés incluir `pages` si conocés el número de páginas de tu edición.

## Agregar o quitar rayos

Editá [roadmap-links.csv](../src/data/roadmap-links.csv). Dejá la cabecera y escribí una fila por conexión con los IDs separados por coma.

```csv
from_book_id,to_book_id
47,48
48,49
48,50
```

Esto conecta *CS:APP* con *Mastering STM32* y conecta *Mastering STM32* con otros dos libros. Para quitar un rayo, borrá solo su fila. Si un libro sale del catálogo, borrá también sus conexiones.

## Verificar y actualizar el README

Después de editar libros, rayos o portadas, ejecutá estos comandos desde la carpeta del repositorio.

```sh
npm run update:readme
npm run build
```

El primer comando actualiza la imagen del mapa y las tablas del README, incluida la portada de cada libro cuando está disponible. El mapa de la web usa el año del navegador. La lista del README refleja la fecha en que la regeneraste. Incluí el catálogo, las imágenes y el README generado cuando subas tus cambios.
