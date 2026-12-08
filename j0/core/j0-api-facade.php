<?php
// PATH: j0/core/j0-api-facade.php
declare(strict_types=1);

if (!defined('J0_EXEC')) {
    exit('Direct access forbidden.');
}

final class J0ApiFacade
{
    public function root(): string
    {
        return j0_root();
    }

    /**
     * @return array<int, string>
     */
    public function use(string ...$domains): array
    {
        return j0_use(...$domains);
    }

    public function assetPath(string $key): ?string
    {
        return j0_asset_path($key);
    }

    public function assetDir(string $key): ?string
    {
        return j0_asset_dir($key);
    }

    public function projectRoot(): string
    {
        return j0_project_root();
    }

    /**
     * @param string|array<int, string> $dirs
     */
    public function mount(string|array $dirs, ?string $projectRoot = null): void
    {
        j0_mount($dirs, $projectRoot);
    }

    /**
     * @param array{deep?: bool, cache?: bool} $options
     */
    public function src(string $id, array $options = []): string
    {
        return j0_src($id, $options);
    }

    /**
     * @param array<string, mixed> $vars
     * @param array{deep?: bool, cache?: bool} $options
     */
    public function text(string $id, array $vars = [], array $options = []): mixed
    {
        return j0_text($id, $vars, $options);
    }

    /**
     * @param array{deep?: bool, cache?: bool} $options
     */
    public function path(string $id, string $legacyFilename = '', array $options = []): string
    {
        return j0_path($id, $legacyFilename, $options);
    }
}