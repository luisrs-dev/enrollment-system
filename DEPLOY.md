# Desplegar cambios en mimatricula.cl

El proyecto se compila en el Mac. El VPS ejecuta NestJS mediante el servicio `matriculas` en `127.0.0.1:3100`. Nginx ya dirige `https://mimatricula.cl` a ese servicio.

## Primera vez desde tu Mac

Comprueba que puedes entrar por SSH con la misma cuenta que usaste para configurar el VPS. El comando usa `root@mimatricula.cl` por defecto. Si te conectas con una IP o un alias SSH, pásalo mediante `DEPLOY_SSH`.

```bash
ssh root@mimatricula.cl
```

El VPS necesita `rsync`, `curl` y `flock` disponibles, y la cuenta SSH debe poder escribir en `/home/repositories/enrollment-system` y reiniciar el servicio.

## Subir una actualización

Desde el repositorio en tu Mac:

```bash
git status
git add -A
git commit -m "Describe el cambio"
git push
pnpm deploy:vps
```

Si usas otra dirección para SSH:

```bash
DEPLOY_SSH=root@IP_DEL_VPS pnpm deploy:vps
```

El comando exige un checkout limpio. Instala las dependencias en el Mac usando el lockfile, compila Angular para la raíz del dominio y compila NestJS. Luego sube `dist/` y una copia del lockfile para verificar las dependencias del VPS. Reemplaza `dist/` cuando la transferencia termina, reinicia `matriculas` y verifica el HTML y la API local. Si la versión nueva falla en esa comprobación, restaura el `dist/` anterior. La base SQLite de `/var/lib/matriculas` y la configuración en `/etc/matriculas.env` están fuera del despliegue.

Después, abre `https://mimatricula.cl/` y prueba la pantalla que cambiaste. Para ver los últimos registros del servidor:

```bash
ssh root@mimatricula.cl 'journalctl -u matriculas -n 50 --no-pager'
```

## Cuando cambian las dependencias

Si cambia `pnpm-lock.yaml`, primero actualiza el checkout del VPS a la misma rama y commit que acabas de subir, e instala las dependencias de Linux. Hazlo desde tu sesión SSH como `root`, donde ya instalaste Node y pnpm:

```bash
cd /home/repositories/enrollment-system
git pull --ff-only
pnpm install --frozen-lockfile --prod
```

Después vuelve a ejecutar `pnpm deploy:vps` desde el Mac. Para cambios de código con el mismo lockfile, el VPS reutiliza sus dependencias instaladas.
