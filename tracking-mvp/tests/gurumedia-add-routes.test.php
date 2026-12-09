<?php
declare(strict_types=1);
require $argv[1];

class RouteTestStatement extends PDOStatement {
    public function __construct(private RouteTestPDO $db, private string $sql) {}
    private array $params = [];
    public function execute(?array $params = null): bool {
        $this->params = $params ?? [];
        if (str_starts_with($this->sql, 'INSERT INTO')) {
            if ($this->db->failInsert) throw new RuntimeException('simulated failure');
            $this->db->routes[$this->params[':presell_host'] . '|' . $this->params[':product_key']] = [
                'customer_id' => $this->params[':customer_id'], 'mcc_customer_id' => $this->params[':mcc_customer_id'],
                'conversion_action_id' => $this->params[':conversion_action_id'],
            ];
        }
        return true;
    }
    public function fetch(int $mode = PDO::FETCH_DEFAULT, int $cursorOrientation = PDO::FETCH_ORI_NEXT, int $cursorOffset = 0): mixed {
        return $this->db->routes[($this->params[':host'] ?? '') . '|' . ($this->params[':product_key'] ?? '')] ?? false;
    }
    public function fetchColumn(int $column = 0): mixed { return 1; }
}
class RouteTestPDO extends PDO {
    public array $routes = [];
    public bool $failInsert = false;
    private bool $transaction = false;
    private array $before = [];
    public function __construct() {}
    public function beginTransaction(): bool { $this->before = $this->routes; return $this->transaction = true; }
    public function commit(): bool { $this->transaction = false; return true; }
    public function rollBack(): bool { $this->routes = $this->before; $this->transaction = false; return true; }
    public function inTransaction(): bool { return $this->transaction; }
    public function query(string $query, ?int $fetchMode = null, mixed ...$fetchModeArgs): PDOStatement|false {
        if (!str_starts_with($query, 'SELECT id FROM gurumedia_google_ads_settings')) throw new RuntimeException('unexpected query');
        return new RouteTestStatement($this, $query);
    }
    public function prepare(string $query, array $options = []): PDOStatement|false { return new RouteTestStatement($this, $query); }
}
function route_test(bool $condition, string $message): void { if (!$condition) throw new RuntimeException($message); }
$db = new RouteTestPDO();
$route = ['presell_host'=>'exemplo.test','product_key'=>'produto','customer_id'=>'1234567890','mcc_customer_id'=>'1234567891','conversion_action_id'=>'123'];
$other = ['presell_host'=>'outro.test','product_key'=>'outro','customer_id'=>'1234567892','mcc_customer_id'=>'1234567891','conversion_action_id'=>'123'];
$db->routes['outro.test|outro'] = array_slice($other, 2);
route_test(gurumedia_sales_google_ads_add_routes($db, [$route]) === ['added'=>1,'conflicts'=>0], 'inclusão');
route_test(gurumedia_sales_google_ads_add_routes($db, [$route]) === ['added'=>0,'conflicts'=>0], 'idempotência');
$changed = $route; $changed['conversion_action_id'] = '456';
route_test(gurumedia_sales_google_ads_add_routes($db, [$changed]) === ['added'=>0,'conflicts'=>1], 'conflito');
route_test($db->routes['exemplo.test|produto']['conversion_action_id'] === '123' && isset($db->routes['outro.test|outro']), 'preservação');
$db->failInsert = true;
try { gurumedia_sales_google_ads_add_routes($db, [['presell_host'=>'terceiro.test'] + array_slice($route, 1)]); throw new RuntimeException('sem falha'); }
catch (RuntimeException $e) { route_test($e->getMessage() === 'simulated failure', 'rollback'); }
route_test(count($db->routes) === 2 && !$db->inTransaction(), 'estado após falha');
echo "OK: inclusão, idempotência, conflito, preservação e rollback\n";
