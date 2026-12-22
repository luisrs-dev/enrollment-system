# Sistema de matrículas escolares

Primera versión desarrollada con Angular, NestJS y SQLite. La planilla PDF se genera en el servidor a partir de los datos de cada solicitud.

## Flujo de matrícula

1. El apoderado completa el formulario público en `/`, puede agregar a varios estudiantes de su hogar y recibe un folio al enviar. Cada estudiante queda con su propio registro en el panel.
2. El equipo escolar ingresa en `/administracion`, busca solicitudes por nombre, RUT, curso o año y filtra por estado o curso.
3. Desde el detalle puede revisar y corregir los antecedentes, guardar el estado y la fecha de matrícula y descargar la planilla horizontal con los espacios para firmar a mano.
4. Una cuenta de administrador también puede crear, editar, activar o desactivar usuarios y restablecer sus contraseñas. El rol Equipo escolar tiene acceso a las solicitudes y al PDF.

La fecha de matrícula se completa en el panel. Las solicitudes parten como pendientes y el equipo escolar puede corregir sus datos desde el detalle. Las autorizaciones y confirmaciones del apoderado se conservan como parte del registro original. Los apoderados se registran mediante una solicitud y reciben un folio, sin tener que crear una cuenta.

## Ejecutar en local

Requisitos: Node.js 22.12 o superior dentro de la rama 22 (o Node.js 24) y pnpm 10.

```sh
pnpm install
export ADMIN_EMAIL='administracion@example.com'
export ADMIN_PASSWORD='reemplazar-por-una-clave-unica'
pnpm start
```

Abre [el formulario local](http://localhost:3000/) o [el panel](http://localhost:3000/administracion). El primer inicio crea el administrador con estas variables. En los siguientes inicios se usan las cuentas guardadas en SQLite, en `data/enrollments.sqlite` por defecto. Usa `DATA_DIR` para elegir otra carpeta y `PORT` para cambiar el puerto.

Para trabajar con recarga del frontend, ejecuta `pnpm dev:api` con las variables del administrador en una terminal y `pnpm dev:web` en otra. El proxy de Angular dirige las solicitudes de `/api` al puerto 3000.

## Planilla

El formato toma como referencia las capturas de la escuela. La primera página reúne los datos de la persona responsable, la familia, la vivienda y los estudiantes. La segunda sección, que comienza en otra página, incluye salud, JUNAEB y los espacios de firma. Las tablas pueden ocupar páginas adicionales cuando se ingresan antecedentes largos. Cada PDF corresponde a un estudiante.

## Portal de certificados

La ruta `/certificados` consulta matrículas en estado Matriculada del año configurado en Administración. Si coincide con el año actual en Chile, genera un certificado de alumno regular. Para otros años genera un comprobante de matrícula. Solo utiliza el RUT del apoderado titular y los seis números anteriores al guion, conservando los ceros. Para probar con datos ficticios usa `ENABLE_RUT_CERTIFICATES=true pnpm start`.

La API queda deshabilitada por defecto. Quien conozca el RUT puede deducir la clave y consultar nombres, cursos y RUT de estudiantes. Antes de abrir el portal a familias se recomienda sustituir la clave por un PIN independiente. El PDF incluye un folio aleatorio sin registro de verificación y espacio para firma manual. Confirma los datos del establecimiento y del director en `api/pdf.ts` antes de emitir documentos.
