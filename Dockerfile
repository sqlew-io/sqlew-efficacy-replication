FROM node:22-bookworm

ARG INSTALL_SQLEW=false

# SSH server
RUN apt-get update && \
    apt-get install -y openssh-server vim sudo && \
    rm -rf /var/lib/apt/lists/* && \
    mkdir /var/run/sshd

# Create non-root user (YOLO mode requires non-root)
RUN useradd -m -s /bin/bash claude && \
    echo 'claude:claude' | chpasswd && \
    usermod -aG sudo claude && \
    echo 'claude ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/claude

# DuckDB CLI
RUN wget -qO /tmp/duckdb.zip https://github.com/duckdb/duckdb/releases/latest/download/duckdb_cli-linux-amd64.zip && \
    unzip -o /tmp/duckdb.zip -d /usr/local/bin && \
    rm /tmp/duckdb.zip

# Claude Code + Playwright CLI
RUN npm i -g @anthropic-ai/claude-code @playwright/cli@latest

# Ensure claude user owns /workspace and ~/.claude
# ~/.claude must be pre-created to prevent root ownership from volume mounts
RUN mkdir -p /workspace /home/claude/.claude && \
    chown claude:claude /workspace /home/claude/.claude

# sqlew (conditional: core + plugin)
# Plugin commands must run as claude user so config is written to ~claude/.claude
RUN if [ "$INSTALL_SQLEW" = "true" ]; then \
      npm i -g sqlew && \
      runuser -u claude -- claude plugin marketplace add sqlew-io/sqlew-plugin && \
      runuser -u claude -- claude plugin install sqlew; \
    fi

WORKDIR /workspace
EXPOSE 22

CMD ["/usr/sbin/sshd", "-D"]
