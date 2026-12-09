#!/usr/bin/env bash

# Определение директории скрипта
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Цвета для вывода в терминал
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
NC='\033[0m' # No Color

# Определение команды Docker Compose
COMPOSE_CMD=""
if docker compose version >/dev/null 2>&1; then
    COMPOSE_CMD="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
    COMPOSE_CMD="docker-compose"
fi

# Проверка доступности Docker daemon
check_docker() {
    if [ -z "$COMPOSE_CMD" ]; then
        echo -e "${RED}[ОШИБКА] Docker Compose не найден в системе!${NC}"
        echo "Убедитесь, что Docker установлен и добавлен в PATH."
        return 1
    fi

    if ! docker info >/dev/null 2>&1; then
        echo -e "${YELLOW}[ВНИМАНИЕ] Docker daemon не запущен или нет прав доступа!${NC}"
        echo "Попробуйте запустить: sudo systemctl start docker"
        echo "Или добавьте пользователя в группу docker: sudo usermod -aG docker \$USER"
        echo ""
    fi
    return 0
}

# Проверка, занят ли порт
is_port_in_use() {
    local port="$1"
    if command -v ss >/dev/null 2>&1; then
        ss -tuln 2>/dev/null | grep -q ":$port " && return 0
    elif command -v lsof >/dev/null 2>&1; then
        lsof -i ":$port" >/dev/null 2>&1 && return 0
    elif command -v fuser >/dev/null 2>&1; then
        fuser "$port/tcp" >/dev/null 2>&1 && return 0
    elif command -v netstat >/dev/null 2>&1; then
        netstat -tuln 2>/dev/null | grep -q ":$port " && return 0
    fi

    # Fallback через node если системных утилит нет
    if command -v node >/dev/null 2>&1; then
        node -e "const s = require('net').createServer(); s.once('error', () => process.exit(0)); s.once('listening', () => { s.close(); process.exit(1); }); s.listen($port);" >/dev/null 2>&1
        return $?
    fi

    return 1
}

# Действия Docker
do_start() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Запуск Docker контейнеров...${NC}"
    echo -e "${CYAN}======================================================${NC}"
    check_docker || return 1
    $COMPOSE_CMD up -d
    echo -e "\n${GREEN}Готово.${NC}"
}

do_stop() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Остановка Docker контейнеров...${NC}"
    echo -e "${CYAN}======================================================${NC}"
    check_docker || return 1
    $COMPOSE_CMD down
    echo -e "\n${GREEN}Готово.${NC}"
}

do_restart() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Перезапуск Docker контейнеров...${NC}"
    echo -e "${CYAN}======================================================${NC}"
    check_docker || return 1
    $COMPOSE_CMD restart
    echo -e "\n${GREEN}Готово.${NC}"
}

do_rebuild() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Пересборка и запуск Docker контейнеров...${NC}"
    echo -e "${CYAN}======================================================${NC}"
    check_docker || return 1
    echo -e "${BOLD}[1/3] Остановка существующих контейнеров...${NC}"
    $COMPOSE_CMD down
    echo -e "\n${BOLD}[2/3] Сборка образов...${NC}"
    if ! $COMPOSE_CMD build; then
        echo -e "\n${RED}[ОШИБКА] Сборка завершилась с ошибкой!${NC}"
        return 1
    fi
    echo -e "\n${BOLD}[3/3] Запуск обновленных контейнеров...${NC}"
    $COMPOSE_CMD up -d
    echo -e "\n${GREEN}Готово.${NC}"
}

format_docker_logs() {
    python3 -u -c '
import json
import re
import sys
from datetime import datetime, timezone

ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
LINE_RE = re.compile(r"^([A-Za-z0-9_.-]+)\s*\|\s?(.*)$")
TS_RE = re.compile(r"^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.\d+)?Z(?:\s+(.*))?$")

RESET = "\033[0m"
BOLD = "\033[1m"
DIM = "\033[2m"
RED = "\033[31m"
GREEN = "\033[32m"
YELLOW = "\033[33m"
BLUE = "\033[34m"
MAGENTA = "\033[35m"
CYAN = "\033[36m"
WHITE = "\033[97m"
BG_GEMMA = "\033[45;97;1m"
BG_JEV = "\033[42;30;1m"
BG_FALLBACK = "\033[43;30;1m"

NOISE_PATTERNS = (
    re.compile(r"GET /health HTTP/1\.1\"\s+200 OK"),
    re.compile(r"POST /decide_many HTTP/1\.1\"\s+200 OK"),
    re.compile(r"^\[JEV_METRIC\]\s+"),
    re.compile(r"^\.{5,}$"),
    re.compile(r"^◇\s+injected env"),
    re.compile(r"^\d+\.\d+\.\d+\.\d+\s+I\s+slot\s+(?:select|launch_slot_|print_timing|release):"),
    re.compile(r"^\d+\.\d+\.\d+\.\d+\s+I\s+slot\s+print_timing:"),
    re.compile(r"graphs reused\s*="),
    re.compile(r"graph reallocs\s*="),
    re.compile(r"prompt eval time\s*="),
    re.compile(r"eval time\s*="),
    re.compile(r"total time\s*="),
)

EMOTION_MAP = {
    "happy": "😊 happy",
    "think": "🤔 think",
    "alert": "⚠️ alert",
    "idle": "💬 idle",
}

def fmt_ms(ms):
    if ms is None:
        return "—"
    ms = float(ms)
    if ms >= 1000.0:
        return f"{ms / 1000.0:.2f} с"
    if ms >= 10.0:
        return f"{ms:.0f} мс"
    return f"{ms:.1f} мс"

def service_badge(svc):
    s = svc.lower()
    if "jev" in s:
        return f"{YELLOW}[JEV   ]{RESET}"
    if "llama" in s or "gemma" in s:
        return f"{MAGENTA}[GEMMA ]{RESET}"
    if "server" in s:
        return f"{CYAN}[SERVER]{RESET}"
    return f"{BLUE}[{svc[:6].upper():<6}]{RESET}"

def parse_ts(raw_msg):
    tm = TS_RE.match(raw_msg)
    if tm:
        try:
            dt = datetime.strptime(tm.group(1), "%Y-%m-%dT%H:%M:%S").replace(tzinfo=timezone.utc).astimezone()
            return dt.strftime("%H:%M:%S"), (tm.group(2) or "").strip()
        except Exception:
            pass
    return datetime.now().strftime("%H:%M:%S"), raw_msg

def format_ai_metric(raw_json, ts):
    try:
        m = json.loads(raw_json)
    except Exception:
        return None
    engine = m.get("engine", "fallback")
    source = m.get("source", "model")
    time_ms = m.get("time_ms", 0.0)
    model_ms = m.get("model_ms", time_ms)
    tokens = int(m.get("tokens") or 0)
    tok_s = float(m.get("tok_s") or 0.0)
    jev_ms = m.get("jev_ms")
    emotion = EMOTION_MAP.get(m.get("emotion", "idle"), m.get("emotion", "idle"))
    action = m.get("action")
    is_err = bool(m.get("error"))

    if engine == "gemma":
        badge = f"{BG_GEMMA} 🧠 GEMMA {RESET}"
    elif engine == "jev":
        badge = f"{BG_JEV} ⚡ JEV   {RESET}"
    else:
        badge = f"{BG_FALLBACK} 🛠 FALLBACK {RESET}"

    if engine == "gemma" and jev_ms is not None:
        time_part = f"{WHITE}{BOLD}⏱ {fmt_ms(time_ms)}{RESET} {DIM}(jev: {fmt_ms(jev_ms)}, gen: {fmt_ms(model_ms)}){RESET}"
    elif source == "rule":
        time_part = f"{WHITE}{BOLD}⏱ {fmt_ms(time_ms)}{RESET} {DIM}(правило){RESET}"
    elif source == "guard":
        time_part = f"{WHITE}{BOLD}⏱ {fmt_ms(time_ms)}{RESET} {DIM}(фильтр){RESET}"
    else:
        time_part = f"{WHITE}{BOLD}⏱ {fmt_ms(time_ms)}{RESET}"

    if tokens > 0 and tok_s > 0:
        speed_part = f"{GREEN}{BOLD}⚡ {tok_s:.1f} ток/с{RESET} {DIM}({tokens} ток){RESET}"
    elif source == "rule":
        speed_part = f"{DIM}⚡ мгновенно (0 ток){RESET}"
    else:
        speed_part = f"{DIM}⚡ — ток/с{RESET}"

    extra_parts = []
    if action:
        extra_parts.append(f"{CYAN}⚙ {action}{RESET}")
    extra_parts.append(emotion)
    if is_err:
        extra_parts.append(f"{RED}{BOLD}✖ ERROR{RESET}")

    extra = " │ ".join(extra_parts)
    return f"{DIM}{ts}{RESET} │ {badge} │ {time_part} │ {speed_part} │ {extra}"

try:
    for raw in sys.stdin:
        line = ANSI_RE.sub("", raw.rstrip("\r\n"))
        if not line.strip():
            continue
        m = LINE_RE.match(line)
        if not m:
            print(line, flush=True)
            continue
        svc, raw_msg = m.group(1), m.group(2).strip()
        if not raw_msg:
            continue
        ts, msg = parse_ts(raw_msg)
        if not msg:
            continue
        if any(p.search(msg) for p in NOISE_PATTERNS):
            continue

        if msg.startswith("[AI_METRIC] "):
            formatted = format_ai_metric(msg[len("[AI_METRIC] "):], ts)
            if formatted:
                print(formatted, flush=True)
                continue

        badge = service_badge(svc)
        low = msg.lower()
        if "[llm error]" in low or "traceback" in low or "error:" in low or "ошибка" in low or re.search(r"\b50\d\b", msg):
            color = RED
        elif "warn:" in low or "[jevclient]" in low or re.search(r"^\d+\.\d+\.\d+\.\d+\s+W\s+", msg):
            color = YELLOW
        elif "ready" in low or "запущен" in low or "listening on" in low or "model loaded" in low:
            color = GREEN
        else:
            color = ""

        if color:
            print(f"{DIM}{ts}{RESET} │ {badge} │ {color}{msg}{RESET}", flush=True)
        else:
            print(f"{DIM}{ts}{RESET} │ {badge} │ {msg}", flush=True)
except (KeyboardInterrupt, BrokenPipeError):
    pass
'
}

# Проксирование ИИ: ожидание готовности сервисов (таймаут ~60с на каждый порт)
wait_ai_ports() {
    local url="$1"
    local name="$2"
    local elapsed=0
    until curl -s -m 2 "$url" >/dev/null 2>&1; do
        if [ "$elapsed" -ge 60 ]; then
            echo -e "${YELLOW}[ВНИМАНИЕ] $name не ответил за 60с, продолжаем без ожидания.${NC}"
            return 1
        fi
        sleep 2
        elapsed=$((elapsed + 2))
    done
    echo -e "${GREEN}$name готов.${NC}"
    return 0
}

# Проксирование ИИ: жив ли туннель (PID-файл, fallback — pgrep)
tunnel_running() {
    local pid_file="$SCRIPT_DIR/.ai-tunnel.pid"
    if [ -f "$pid_file" ]; then
        local pid
        pid=$(cat "$pid_file" 2>/dev/null)
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            return 0
        fi
    fi
    pgrep -f "ssh.*127.0.0.1:8080" >/dev/null 2>&1
}

# Общая часть запуска ИИ: ожидание портов + поднятие туннеля
start_ai_tunnel() {
    echo -e "\n${BOLD}Ожидание готовности ИИ-сервисов...${NC}"
    wait_ai_ports "http://localhost:8080/health" "llama-server (8080)"
    wait_ai_ports "http://localhost:8001/docs" "jev-service (8001)"

    if tunnel_running; then
        echo -e "${YELLOW}[ВНИМАНИЕ] Туннель к VPS уже запущен!${NC}"
        return 0
    fi

    echo "Запуск SSH-туннеля к VPS в фоновом режиме..."
    # -N: без shell; ServerAlive* — контроль живости; ExitOnForwardFailure — выход, если порт занят
    nohup ssh -N \
        -R 127.0.0.1:8080:localhost:8080 \
        -R 127.0.0.1:8001:localhost:8001 \
        -o ServerAliveInterval=30 -o ServerAliveCountMax=3 \
        -o ExitOnForwardFailure=yes \
        root@2.27.2.124 > "$SCRIPT_DIR/.ai-tunnel.log" 2>&1 &
    local tunnel_pid=$!
    echo "$tunnel_pid" > "$SCRIPT_DIR/.ai-tunnel.pid"

    sleep 3
    if ! kill -0 "$tunnel_pid" 2>/dev/null; then
        if grep -q "remote port forwarding failed" "$SCRIPT_DIR/.ai-tunnel.log" 2>/dev/null; then
            echo -e "${RED}[ОШИБКА] ИИ уже хостит кто-то другой, одновременно работает только один туннель.${NC}"
            echo -e "Дождитесь его остановки или используйте пункт R (AI Rebuild) после освобождения VPS."
        else
            echo -e "${RED}[ОШИБКА] Туннель завершился сразу после запуска. Логи (.ai-tunnel.log):${NC}"
            cat "$SCRIPT_DIR/.ai-tunnel.log"
        fi
        rm -f "$SCRIPT_DIR/.ai-tunnel.pid"
        return 1
    fi

    echo -e "${GREEN}Туннель запущен (PID: $tunnel_pid).${NC}"
    echo -e "\n${BOLD}Проверка: http://2.27.2.124/api/ai/status — оба флага должны быть true.${NC}"
}

do_ai() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Запуск ИИ-сервисов и туннеля к VPS...${NC}"
    echo -e "${CYAN}======================================================${NC}"
    check_docker || return 1
    $COMPOSE_CMD up -d llama-server jev-service
    if [ $? -ne 0 ]; then
        echo -e "\n${RED}[ОШИБКА] Не удалось запустить ИИ-сервисы!${NC}"
        return 1
    fi
    start_ai_tunnel
}

do_rebuild_ai() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Пересборка и запуск ИИ-сервисов...${NC}"
    echo -e "${CYAN}======================================================${NC}"
    check_docker || return 1
    echo -e "${BOLD}[1/3] Сборка образов ИИ-сервисов...${NC}"
    if ! $COMPOSE_CMD build llama-server jev-service; then
        echo -e "\n${RED}[ОШИБКА] Сборка завершилась с ошибкой!${NC}"
        return 1
    fi
    echo -e "\n${BOLD}[2/3] Запуск ИИ-сервисов...${NC}"
    $COMPOSE_CMD up -d llama-server jev-service
    if [ $? -ne 0 ]; then
        echo -e "\n${RED}[ОШИБКА] Не удалось запустить ИИ-сервисы!${NC}"
        return 1
    fi
    echo -e "\n${BOLD}[3/3] Подключение туннеля к VPS...${NC}"
    start_ai_tunnel
}

do_stop_ai() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Остановка туннеля и ИИ-сервисов...${NC}"
    echo -e "${CYAN}======================================================${NC}"
    local stopped=0
    local pid_file="$SCRIPT_DIR/.ai-tunnel.pid"

    # 1. Туннель: по сохраненному PID
    if [ -f "$pid_file" ]; then
        local pid
        pid=$(cat "$pid_file" 2>/dev/null)
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            kill "$pid" 2>/dev/null || true
            sleep 2
            if kill -0 "$pid" 2>/dev/null; then
                kill -9 "$pid" 2>/dev/null || true
            fi
            stopped=1
        fi
        rm -f "$pid_file"
    fi

    # 2. Туннель: fallback по процессам ssh с нашими портами
    pkill -f "ssh.*127.0.0.1:8080" 2>/dev/null && stopped=1
    pkill -f "ssh.*127.0.0.1:8001" 2>/dev/null && stopped=1

    # 3. Контрольная проверка
    if pgrep -f "ssh.*127.0.0.1:8080" >/dev/null 2>&1 || pgrep -f "ssh.*127.0.0.1:8001" >/dev/null 2>&1; then
        echo -e "${YELLOW}[ВНИМАНИЕ] Некоторые ssh-процессы туннеля всё ещё живы — потребовалось ручное вмешательство.${NC}"
    fi

    if [ $stopped -eq 1 ]; then
        echo -e "${GREEN}Туннель остановлен.${NC}"
    else
        echo -e "${YELLOW}Туннель не был запущен.${NC}"
    fi

    # 4. Контейнеры: именно stop, чтобы не терять тома и конфигурацию
    echo ""
    if [ -n "$COMPOSE_CMD" ] && docker info >/dev/null 2>&1; then
        $COMPOSE_CMD stop llama-server jev-service
    fi

    echo -e "\n${GREEN}ИИ остановлен. VPS вернулся в режим без нейросетей (http://2.27.2.124/api/ai/status → false).${NC}"
}

do_logs() {
    echo -e "${CYAN}========================================================================${NC}"
    echo -e "  Модели:  \033[42;30;1m ⚡ JEV \033[0m System 1   |   \033[45;97;1m 🧠 GEMMA \033[0m System 2   |   ${CYAN}[SERVER]${NC}"
    echo -e "  Показатели: время ответа, активная нейросеть, скорость (ток/с)"
    echo -e "${CYAN}========================================================================${NC}"
    check_docker || return 1

    if [ "${1:-}" = "--raw" ]; then
        $COMPOSE_CMD logs -f --tail=80 || true
        return 0
    fi

    if command -v python3 >/dev/null 2>&1; then
        trap ':' INT
        $COMPOSE_CMD logs -f -t --tail=80 2>&1 | format_docker_logs || true
        trap - INT
    else
        $COMPOSE_CMD logs -f -t --tail=80 || true
    fi
}

do_status() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Статус сервисов Aerocast:${NC}"
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${BOLD}[Docker контейнеры]:${NC}"
    if [ -n "$COMPOSE_CMD" ]; then
        check_docker
        $COMPOSE_CMD ps
    else
        echo -e "${RED}Docker Compose не установлен.${NC}"
    fi

    echo -e "\n${BOLD}[Фронтенд - порт 5173]:${NC}"
    if is_port_in_use 5173; then
        echo -e "${GREEN}Фронтенд РАБОТАЕТ: http://localhost:5173${NC}"
    else
        echo -e "${YELLOW}Фронтенд НЕ запущен.${NC}"
    fi

    echo -e "\n${BOLD}[ИИ-сервисы (llama-server, jev-service)]:${NC}"
    if [ -n "$COMPOSE_CMD" ]; then
        $COMPOSE_CMD ps llama-server jev-service 2>/dev/null || true
    else
        echo -e "${RED}Docker Compose не установлен.${NC}"
    fi

    echo -e "\n${BOLD}[Туннель к VPS]:${NC}"
    if tunnel_running; then
        echo -e "${GREEN}Туннель РАБОТАЕТ (VPS подключен к локальным ИИ).${NC}"
    else
        echo -e "${YELLOW}Туннель НЕ запущен.${NC}"
    fi
    echo ""
}

# Действия Фронтенда
do_start_front() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Запуск фронтенда (React / Vite)...${NC}"
    echo -e "${CYAN}======================================================${NC}"

    if is_port_in_use 5173; then
        echo -e "${YELLOW}[ВНИМАНИЕ] Фронтенд уже запущен на порту 5173!${NC}"
        echo -e "URL: ${BOLD}http://localhost:5173${NC}"
        return 0
    fi

    if [ ! -d "$SCRIPT_DIR/frontend/node_modules" ]; then
        echo -e "${YELLOW}[ИНФО] Папка node_modules не найдена. Установка зависимостей...${NC}"
        (cd "$SCRIPT_DIR/frontend" && npm install)
        if [ $? -ne 0 ]; then
            echo -e "${RED}[ОШИБКА] Не удалось установить зависимости фронтенда!${NC}"
            return 1
        fi
    fi

    echo "Запуск Vite в фоновом режиме..."
    cd "$SCRIPT_DIR/frontend"
    nohup npm run dev > "$SCRIPT_DIR/frontend.log" 2>&1 &
    local front_pid=$!
    echo "$front_pid" > "$SCRIPT_DIR/.frontend.pid"
    cd "$SCRIPT_DIR"

    sleep 1
    if kill -0 "$front_pid" 2>/dev/null; then
        echo -e "\n${GREEN}Фронтенд успешно запущен (PID: $front_pid)!${NC}"
        echo -e "Логи пишутся в файл: ${BOLD}frontend.log${NC}"
        echo -e "Откройте в браузере: ${BOLD}http://localhost:5173${NC}"
    else
        echo -e "\n${RED}[ОШИБКА] Не удалось запустить фронтенд. Логи (frontend.log):${NC}"
        cat "$SCRIPT_DIR/frontend.log"
    fi
}

do_stop_front() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Выключение фронтенда...${NC}"
    echo -e "${CYAN}======================================================${NC}"
    local stopped=0
    local pid_file="$SCRIPT_DIR/.frontend.pid"

    # 1. Остановка по сохраненному PID
    if [ -f "$pid_file" ]; then
        local pid
        pid=$(cat "$pid_file" 2>/dev/null)
        if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
            kill "$pid" 2>/dev/null || true
            sleep 1
            if kill -0 "$pid" 2>/dev/null; then
                kill -9 "$pid" 2>/dev/null || true
            fi
            stopped=1
        fi
        rm -f "$pid_file"
    fi

    # 2. Остановка по занятому порту 5173
    if command -v fuser >/dev/null 2>&1; then
        if fuser 5173/tcp >/dev/null 2>&1; then
            fuser -k -9 5173/tcp >/dev/null 2>&1 || true
            stopped=1
        fi
    elif command -v lsof >/dev/null 2>&1; then
        local pids
        pids=$(lsof -ti:5173 2>/dev/null)
        if [ -n "$pids" ]; then
            kill -9 $pids 2>/dev/null || true
            stopped=1
        fi
    fi

    # 3. Fallback: pkill
    if pkill -f "node.*vite" 2>/dev/null; then
        stopped=1
    fi

    if [ $stopped -eq 1 ]; then
        echo -e "${GREEN}Фронтенд успешно остановлен.${NC}"
    else
        echo -e "${YELLOW}Фронтенд не был запущен: порт 5173 свободен.${NC}"
    fi
}

do_restart_front() {
    do_stop_front
    sleep 1
    do_start_front
}

do_logs_front() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Просмотр логов фронтенда (frontend.log, Ctrl+C для выхода)${NC}"
    echo -e "${CYAN}======================================================${NC}"
    if [ -f "$SCRIPT_DIR/frontend.log" ]; then
        tail -f "$SCRIPT_DIR/frontend.log"
    else
        echo -e "${YELLOW}Файл frontend.log пока не создан.${NC}"
    fi
}

# Комплексные команды
do_start_all() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Запуск всей системы: Docker + Фронтенд${NC}"
    echo -e "${CYAN}======================================================${NC}"
    check_docker || return 1
    echo -e "${BOLD}[1/2] Запуск Docker контейнеров (Бэкенд + LLM)...${NC}"
    $COMPOSE_CMD up -d
    echo ""
    echo -e "${BOLD}[2/2] Запуск фронтенда...${NC}"
    if is_port_in_use 5173; then
        echo -e "${YELLOW}Фронтенд уже запущен: http://localhost:5173${NC}"
    else
        cd "$SCRIPT_DIR/frontend"
        nohup npm run dev > "$SCRIPT_DIR/frontend.log" 2>&1 &
        echo $! > "$SCRIPT_DIR/.frontend.pid"
        cd "$SCRIPT_DIR"
        echo -e "${GREEN}Фронтенд запущен!${NC}"
    fi
    echo -e "\n${CYAN}======================================================${NC}"
    echo -e "${GREEN}Все сервисы запущены:${NC}"
    echo -e "  Фронтенд: ${BOLD}http://localhost:5173${NC}"
    echo -e "  Бэкенд:   ${BOLD}http://localhost:3000${NC}"
    echo -e "  LLM:      ${BOLD}http://localhost:8080${NC}"
    echo -e "${CYAN}======================================================${NC}"
}

do_stop_all() {
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${CYAN}Остановка всей системы: Docker + Фронтенд${NC}"
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${BOLD}[1/2] Остановка Docker контейнеров...${NC}"
    check_docker
    $COMPOSE_CMD down
    echo ""
    echo -e "${BOLD}[2/2] Остановка фронтенда...${NC}"
    do_stop_front
    echo -e "\n${GREEN}Все сервисы остановлены.${NC}"
}

do_help() {
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${BOLD}Использование:${NC} ./launch.sh [команда]"
    echo -e "${CYAN}======================================================${NC}"
    echo "Запуск без параметров открывает интерактивное меню."
    echo ""
    echo -e "${BOLD}Команды Docker:${NC}"
    echo "  start          - Запуск контейнеров в фоновом режиме (up -d)"
    echo "  stop           - Остановка контейнеров (down)"
    echo "  restart        - Перезапуск работающих контейнеров"
    echo "  rebuild        - Пересборка образов и запуск (down, build, up -d)"
    echo "  logs           - Просмотр логов Docker в реальном времени"
    echo "  status         - Просмотр статуса Docker и фронтенда"
    echo ""
    echo -e "${BOLD}Команды Фронтенда:${NC}"
    echo "  front          - Запуск фронтенда (React / Vite)"
    echo "  stop-front     - Выключение фронтенда"
    echo "  restart-front  - Перезапуск фронтенда"
    echo "  logs-front     - Просмотр логов фронтенда"
    echo ""
    echo -e "${BOLD}Комплексные команды:${NC}"
    echo "  all            - Запуск Docker и фронтенда"
    echo "  stop-all       - Остановка Docker и фронтенда"
    echo ""
    echo -e "${BOLD}Проксирование ИИ (туннель к VPS):${NC}"
    echo "  ai             - Запустить ИИ-сервисы и туннель к VPS"
    echo "  rebuild-ai     - Пересобрать образы ИИ и запустить туннель"
    echo "  stop-ai        - Остановить туннель и ИИ-сервисы"
    echo -e "${CYAN}======================================================${NC}"
}

# Обработка аргументов командной строки
if [ $# -gt 0 ]; then
    case "$1" in
        start|up)             do_start ;;
        stop|down)            do_stop ;;
        restart)              do_restart ;;
        rebuild|build)        do_rebuild ;;
        logs)                 shift; do_logs "$@" ;;
        status|ps)            do_status ;;
        start-front|front-start|front|frontend) do_start_front ;;
        stop-front|front-stop) do_stop_front ;;
        restart-front)        do_restart_front ;;
        logs-front)           do_logs_front ;;
        all|start-all)        do_start_all ;;
        stop-all)             do_stop_all ;;
        ai)                   do_ai ;;
        rebuild-ai)           do_rebuild_ai ;;
        stop-ai)              do_stop_ai ;;
        help|-h|--help)       do_help ;;
        *)
            echo -e "${RED}[ОШИБКА] Неизвестный параметр: $1${NC}"
            echo "Доступные команды: start, stop, restart, rebuild, logs, status, front, stop-front, all, stop-all, ai, rebuild-ai, stop-ai"
            exit 1
            ;;
    esac
    exit 0
fi

# Интерактивное меню
while true; do
    clear
    echo -e "${CYAN}======================================================${NC}"
    echo -e "${BOLD}               AEROCAST CONTROL MANAGER                ${NC}"
    echo -e "${CYAN}======================================================${NC}"
    echo ""
    echo -e "${BOLD} [Docker - Бэкенд и LLM]${NC}"
    echo "   1. Start       - Запустить контейнеры (up -d)"
    echo "   2. Stop        - Остановить контейнеры (down)"
    echo "   3. Restart     - Перезапустить контейнеры"
    echo "   4. Rebuild     - Пересобрать и перезапустить"
    echo "   5. Logs        - Просмотр логов Docker (real-time)"
    echo "   6. Status      - Статус сервисов и фронтенда"
    echo ""
    echo -e "${BOLD} [Фронтенд - React / Vite]${NC}"
    echo "   7. Start Front - Запустить фронтенд"
    echo "   8. Stop Front  - Выключить фронтенд"
    echo "   9. Restart F.  - Перезапустить фронтенд"
    echo "   L. Logs Front  - Просмотр логов фронтенда"
    echo ""
    echo -e "${BOLD} [Комплекс]${NC}"
    echo "   A. Start All   - Запустить всё (Docker + Фронтенд)"
    echo "   S. Stop All    - Остановить всё (Docker + Фронтенд)"
    echo ""
    echo -e "${BOLD} [ПРОКСИРОВАНИЕ ИИ]${NC}"
    echo "   I. AI Start    - Запустить ИИ-сервисы и туннель к VPS"
    echo "   R. AI Rebuild  - Пересобрать образы и запустить ИИ-сервисы"
    echo "   X. Stop AI     - Остановить туннель и ИИ-сервисы"
    echo "   0. Exit        - Выход"
    echo ""
    echo -e "${CYAN}======================================================${NC}"
    read -rp "Выберите действие: " choice

    case "$choice" in
        1) do_start ;;
        2) do_stop ;;
        3) do_restart ;;
        4) do_rebuild ;;
        5) do_logs ;;
        6) do_status ;;
        7) do_start_front ;;
        8) do_stop_front ;;
        9) do_restart_front ;;
        l|L) do_logs_front ;;
        a|A) do_start_all ;;
        s|S) do_stop_all ;;
        i|I) do_ai ;;
        r|R) do_rebuild_ai ;;
        x|X) do_stop_ai ;;
        0|q|Q)
            echo "Выход..."
            exit 0
            ;;
        *)
            echo -e "\n${RED}Неверный выбор! Пожалуйста, выберите пункт из меню.${NC}"
            sleep 2
            continue
            ;;
    esac

    echo ""
    read -rp "Нажмите Enter для возврата в меню..." _
done
