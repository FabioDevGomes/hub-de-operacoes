from pathlib import Path
import re
import subprocess
import os

root = Path(__file__).resolve().parents[1]
source = (root / 'tracking-mvp/tools/tracking-clicks-report-service.php').read_text(encoding='utf-8')
section = source.split('function tracking_clicks_campaign_advance', 1)[1]
query = re.search(r'\$pdo->prepare\("(.*?)"\);', section, re.S).group(1)
query = query.replace(':start_at', "'2026-12-01 00:00:00'").replace(':end_at', "'2026-12-02 00:00:00'").replace(':campaign_id', "'123'")
sql = '''CREATE DATABASE IF NOT EXISTS test_hub; USE test_hub;
DROP TABLE IF EXISTS tracking_events, tracking_allowed_domains;
CREATE TABLE tracking_allowed_domains(page_host VARCHAR(253) PRIMARY KEY, platform VARCHAR(32));
CREATE TABLE tracking_events(presell_host VARCHAR(253), visitor_id VARCHAR(36), event_type VARCHAR(32), is_test TINYINT NULL, received_at_utc DATETIME(3), utm_campaign VARCHAR(255));
INSERT INTO tracking_allowed_domains VALUES ('example.com','gurumedia'),('other.com','clickbank');
INSERT INTO tracking_events VALUES
('example.com','a','page_view',0,'2026-12-01 10:00:00','123'),
('example.com','a','outbound_click',0,'2026-12-01 10:01:00','123'),
('example.com','a','outbound_click',0,'2026-12-01 10:02:00','123'),
('example.com','b','page_view',0,'2026-12-01 10:00:00','123'),
('example.com','b','outbound_click',1,'2026-12-01 10:01:00','123'),
('example.com','c','page_view',NULL,'2026-12-01 10:00:00','123'),
('example.com','c','outbound_click',0,'2026-12-01 10:01:00','123'),
('example.com','d','page_view',1,'2026-12-01 10:00:00','123'),
('example.com','e','page_view',0,'2026-12-01 10:00:00','123'),
('example.com','f','outbound_click',0,'2026-12-01 10:00:00','123'),
('example.com','g','page_view',0,'2026-12-01 10:00:00','999'),
('other.com','h','page_view',0,'2026-12-01 10:00:00','123'),
('example.com','i','page_view',0,'2026-11-30 23:59:59','123');
''' + query + ';'
env = os.environ.copy()
env['LD_LIBRARY_PATH'] = '/tmp/hub-mysql-check/root/usr/lib/x86_64-linux-gnu'
result = subprocess.run(['/tmp/hub-mysql-check/root/usr/bin/mysql','--no-defaults','--socket=/tmp/hub-mysql-check/mysql.sock','-u','root','--batch','--skip-column-names'], input=sql, text=True, check=True, capture_output=True, env=env)
assert result.stdout.strip() == '2\t1\t2\t1', repr(result.stdout)
print('MySQL: 2 sessões elegíveis, 1 avanço, 2 testes e 1 desconhecida; filtros e deduplicação verificados.')
