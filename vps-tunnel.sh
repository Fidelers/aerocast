#!/usr/bin/env bash
echo "Всё запущено (Ctrl+C для остановки)"
autossh -M 0 -N -R 0.0.0.0:80:localhost:3000 root@2.27.2.124
