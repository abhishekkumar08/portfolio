# Deploying the Payment Universe to the Oracle Cloud VM

**Target VM**: Ubuntu 24.04, public IP **YOUR_VM_IP**,
SSH user **ubuntu**, key **`~/Downloads/your-vm-key.key`**, Caddy already installed.

The site is a **static build** (`dist/`) — no Node runtime needed on the server.
We serve it with Caddy's `file-server` on **port 8080**, as its own `portfolio.service`,
so it runs **alongside AceLab without touching its config**.

---

## Fastest path — the script

```bash
cd ~/Documents/"New project"/abhishek-universe
SKIP_BUILD=1 ./deploy.sh      # deploys the dist/ that's already built
# or just ./deploy.sh         # rebuilds, then deploys
```

Then do the **one-time firewall step** below and open <http://YOUR_VM_IP:8080>.

---

## One-time: open the port in Oracle Cloud

Oracle blocks all inbound ports except 22 by default. You must allow TCP **8080** at the cloud layer (the script already opens the VM's own `ufw`).

**Console:** Compute → your instance → *Virtual Cloud Network* → *Security Lists* →
the subnet's security list → **Add Ingress Rules**:
- Source CIDR: `0.0.0.0/0`
- IP Protocol: `TCP`
- Destination Port Range: `8080`
- Save.

**Or via OCI CLI** (if configured locally):
```bash
oci network security-list update --security-list-id <OCID> --force \
  --ingress-security-rules '[{"source":"0.0.0.0/0","protocol":"6","tcpOptions":{"destinationPortRange":{"min":8080,"max":8080}}}]'
```

---

## Manual steps (what the script does)

```bash
# 0) from your Mac — key perms + upload the zip
chmod 400 ~/Downloads/your-vm-key.key
scp -i ~/Downloads/your-vm-key.key \
    ~/Downloads/abhishek-universe-dist.zip \
    ubuntu@YOUR_VM_IP:/tmp/

# 1) ssh in
ssh -i ~/Downloads/your-vm-key.key ubuntu@YOUR_VM_IP
```

```bash
# --- on the VM ---
# 2) unpack the build
sudo rm -rf /var/www/abhishek-universe
sudo mkdir -p /var/www/abhishek-universe
sudo unzip -o /tmp/abhishek-universe-dist.zip -d /var/www/abhishek-universe

# 3) a systemd service that serves it with Caddy on :8080
sudo tee /etc/systemd/system/portfolio.service >/dev/null <<'UNIT'
[Unit]
Description=Abhishek Universe static portfolio
After=network.target

[Service]
ExecStart=/usr/bin/caddy file-server --root /var/www/abhishek-universe --listen :8080
Restart=on-failure

[Install]
WantedBy=multi-user.target
UNIT

sudo systemctl daemon-reload
sudo systemctl enable --now portfolio

# 4) open the VM firewall
sudo ufw allow 8080/tcp

# 5) verify locally on the box
curl -I http://localhost:8080
```

Visit **<http://YOUR_VM_IP:8080>**.

> Port 8080 taken? Check with `sudo lsof -i :8080`, pick another (e.g. 8090),
> and change it in both the service's `--listen` and the Oracle ingress + `ufw` rules.

---

## Redeploying after changes

```bash
cd ~/Documents/"New project"/abhishek-universe
SKIP_BUILD=1 ./deploy.sh     # (or ./deploy.sh to rebuild first)
```

Or by hand: rebuild (`npm run build`), re-zip `dist/`, `scp` it up, re-unzip into
`/var/www/abhishek-universe`, then `sudo systemctl restart portfolio`.

---

## Optional: custom domain + automatic HTTPS

Caddy gives free auto-HTTPS if you point a domain at the VM. Add a DNS **A record**
→ `YOUR_VM_IP`, then use a Caddyfile site instead of the file-server service:

```caddyfile
# /etc/caddy/Caddyfile  (append a new block — won't disturb other sites)
yourdomain.com {
    root * /var/www/abhishek-universe
    file_server
    encode gzip
}
```
```bash
sudo systemctl reload caddy      # the main caddy service, not portfolio.service
sudo ufw allow 80,443/tcp
```
Also add Oracle ingress rules for TCP **80** and **443**. Then you can stop the
port-8080 service: `sudo systemctl disable --now portfolio`.

(Static site, no login — plain `http://…:8080` works fine. HTTPS is just nicer and
required only if you later add anything that needs a secure context.)

---

## Troubleshooting

| Symptom | Check |
|---|---|
| Page won't load from your laptop | Oracle **ingress rule** for the port (most common), then `sudo ufw status` |
| `curl localhost:8080` fails on the VM | `sudo systemctl status portfolio` · `journalctl -u portfolio -e` |
| `caddy: command not found` | `./deploy.sh` auto-installs it; or `sudo apt install caddy` |
| Port already in use | `sudo lsof -i :8080` → pick another port everywhere |
