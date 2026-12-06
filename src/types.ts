export type Requirement = 'required' | 'optional' | 'prohibited';

export interface FieldDefinition {
  requirement: Requirement;
  caseSensitive: boolean;
  nativeName?: string;
  normalizationRules?: string[];
  /** Regular expression the (normalized) value must match, when the type defines one. */
  permittedCharacters?: string;
  note?: string;
}

export interface QualifierDefinition {
  key: string;
  requirement: Requirement;
  description?: string;
  nativeName?: string;
  defaultValue?: string;
}

export interface TypeDefinition {
  type: string;
  typeName: string;
  description: string;
  repository: {
    useRepository: boolean;
    defaultRepositoryUrl?: string;
  };
  namespace: FieldDefinition;
  name: FieldDefinition;
  version: FieldDefinition;
  subpath?: FieldDefinition;
  qualifiers?: QualifierDefinition[];
  examples: string[];
}

// Internal registry
const registry = new Map<string, TypeDefinition>();
const builtinTypes = new Set<string>();

/** Deep-freeze an object and all nested objects. */
function deepFreeze<T extends object>(obj: T): T {
  Object.freeze(obj);
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object' && !Object.isFrozen(val)) {
      deepFreeze(val as object);
    }
  }
  return obj;
}

/**
 * Look up a registered PURL type definition.
 * Returns a frozen object — mutations will throw in strict mode.
 */
export function lookupType(typ: string): TypeDefinition | undefined {
  return registry.get(typ.toLowerCase());
}

/**
 * Get all registered type identifiers, sorted alphabetically.
 */
export function registeredTypes(): string[] {
  return Array.from(registry.keys()).sort();
}

/**
 * Register a custom type definition.
 * Cannot override built-in spec types — only new types or previously user-registered types.
 */
export function registerType(def: TypeDefinition): void {
  const key = def.type.toLowerCase();
  if (builtinTypes.has(key)) {
    throw new Error(`cannot override built-in type "${key}"`);
  }
  registry.set(key, deepFreeze(structuredClone(def)));
}

const permittedCache = new Map<string, RegExp>();

/** @internal Compile (once) a type definition's permitted_characters pattern. */
export function permittedRegExp(pattern: string): RegExp {
  let re = permittedCache.get(pattern);
  if (!re) {
    re = new RegExp(pattern);
    permittedCache.set(pattern, re);
  }
  return re;
}

// Helper to define types concisely
function defType(
  type: string,
  typeName: string,
  description: string,
  opts: {
    repo?: string;
    /** Set false for types whose definition says use_repository: false. */
    useRepo?: boolean;
    ns?: Requirement;
    nsCaseSensitive?: boolean;
    nsNormRules?: string[];
    nameCaseSensitive?: boolean;
    nameNormRules?: string[];
    namePermitted?: string;
    versionCaseSensitive?: boolean;
    versionNormRules?: string[];
    versionPermitted?: string;
    subpath?: Requirement;
    qualifiers?: QualifierDefinition[];
    examples?: string[];
  } = {}
): void {
  const def: TypeDefinition = {
    type,
    typeName,
    description,
    repository: {
      useRepository: opts.useRepo ?? true,
      defaultRepositoryUrl: opts.repo,
    },
    namespace: {
      requirement: opts.ns ?? 'optional',
      caseSensitive: opts.nsCaseSensitive ?? true,
      normalizationRules: opts.nsNormRules,
    },
    name: {
      requirement: 'required',
      caseSensitive: opts.nameCaseSensitive ?? true,
      normalizationRules: opts.nameNormRules,
      permittedCharacters: opts.namePermitted,
    },
    version: {
      requirement: 'optional',
      caseSensitive: opts.versionCaseSensitive ?? true,
      normalizationRules: opts.versionNormRules,
      permittedCharacters: opts.versionPermitted,
    },
    subpath: opts.subpath
      ? { requirement: opts.subpath, caseSensitive: true }
      : undefined,
    qualifiers: opts.qualifiers,
    examples: opts.examples ?? [],
  };
  registry.set(type, deepFreeze(def));
  builtinTypes.add(type);
}

// Register all PURL types from the purl-spec type definitions
// (https://github.com/package-url/purl-spec/tree/main/types).
// A field whose definition does not state case sensitivity is treated as
// case-sensitive: its value is preserved as given.

defType('alpm', 'Arch Linux package', 'Arch Linux packages and other users of the libalpm/pacman package manager', {
  ns: 'required',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  nsNormRules: ['It is not case sensitive and shall be lowercased.'],
  versionNormRules: ['normalize version as specified in vercmp(8) at https://man.archlinux.org/man/vercmp.8#DESCRIPTION as part of alpm.'],
  qualifiers: [
    { key: 'arch', requirement: 'optional' },
  ],
  examples: [
    'pkg:alpm/arch/pacman@6.0.1-1?arch=x86_64',
    'pkg:alpm/arch/python-pip@21.0-1?arch=any',
    'pkg:alpm/arch/containers-common@1:0.47.4-4?arch=x86_64',
  ],
});

defType('apk', 'APK-based packages', 'Alpine Linux APK-based packages', {
  ns: 'required',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  qualifiers: [
    { key: 'arch', requirement: 'optional' },
  ],
  examples: [
    'pkg:apk/alpine/curl@7.83.0-r0?arch=x86',
    'pkg:apk/alpine/apk@2.12.9-r3?arch=x86',
  ],
});

defType('bazel', 'Bazel modules', 'Bazel modules as specified at https://bazel.build/external/module', {
  repo: 'https://bcr.bazel.build',
  ns: 'prohibited',
  subpath: 'optional',
  qualifiers: [
    { key: 'repository_url', requirement: 'optional', defaultValue: 'https://bcr.bazel.build' },
  ],
  examples: [
    'pkg:bazel/rules_java@7.8.0',
    'pkg:bazel/curl@8.8.0.bcr.1',
    'pkg:bazel/curl@8.8.0?repository_url=https:%2F%2Fexample.org%2Fbazel-registry',
    'pkg:bazel/rules_java@8.5.0#java/runfiles',
    'pkg:bazel/rules_java@8.5.0#java/runfiles:runfiles',
    'pkg:bazel/rules_go@0.48.0#go',
  ],
});

defType('bitbucket', 'Bitbucket', 'Bitbucket-based packages', {
  repo: 'https://bitbucket.org',
  ns: 'required',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  examples: [
    'pkg:bitbucket/birkenfeld/pygments-main@244fd47e07d1014f0aed9c',
  ],
});

defType('bitnami', 'Bitnami', 'Bitnami-based packages', {
  repo: 'https://downloads.bitnami.com/files/stacksmith',
  ns: 'prohibited',
  nameCaseSensitive: false,
  qualifiers: [
    { key: 'arch', requirement: 'optional', defaultValue: 'amd64' },
    { key: 'distro', requirement: 'optional' },
  ],
  examples: [
    'pkg:bitnami/wordpress?distro=debian-12',
    'pkg:bitnami/wordpress@6.2.0?distro=debian-12',
    'pkg:bitnami/wordpress@6.2.0?arch=arm64&distro=debian-12',
    'pkg:bitnami/wordpress@6.2.0?arch=arm64&distro=photon-4',
  ],
});

defType('brew', 'Homebrew', 'Homebrew packages for macOS and Linux', {
  repo: 'https://formulae.brew.sh/',
  ns: 'optional',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  qualifiers: [
    { key: 'repository_url', requirement: 'optional' },
  ],
  examples: [
    'pkg:brew/sqlite@3.43.2',
    'pkg:brew/go',
    'pkg:brew/postgresql%4012@12.17',
    'pkg:brew/homebrew/core/sqlite@3.43.2',
    'pkg:brew/some-org/some-tap/some-app@1.2.3?repository_url=https:%2F%2Fgithub.com%2Fsome-org%2Fhomebrew-some-tap.git',
  ],
});

defType('cargo', 'Cargo', 'Cargo packages for Rust', {
  repo: 'https://crates.io/',
  ns: 'prohibited',
  examples: [
    'pkg:cargo/rand@0.7.2',
    'pkg:cargo/clap@2.33.0',
    'pkg:cargo/structopt@0.3.11',
  ],
});

defType('chrome-extension', 'Chrome Browser Extensions', 'Chrome Browser Extensions', {
  repo: 'https://chromewebstore.google.com/',
  ns: 'prohibited',
  nameCaseSensitive: false,
  namePermitted: '^[a-p]{32}$',
  versionPermitted: '^\\d+(\\.\\d+){0,3}$',
  examples: [
    'pkg:chrome-extension/hlepfoohegkhhmjieoechaddaejaokhf@25.7.1',
    'pkg:chrome-extension/dncgedbnidfkppmdgfgidcepclnokpkb@6.0.2.3611',
    'pkg:chrome-extension/kanfjhdeebkfgkbmnfknhejpadhlmiab@0.6',
    'pkg:chrome-extension/dlpngalgnefjeiefhmpklpfiohadpglk@1',
    'pkg:chrome-extension/dlpngalgnefjeiefhmpklpfiohadpglk',
  ],
});

defType('cocoapods', 'CocoaPods', 'CocoaPods pods', {
  repo: 'https://cdn.cocoapods.org/',
  ns: 'prohibited',
  subpath: 'optional',
  examples: [
    'pkg:cocoapods/AFNetworking@4.0.1',
    'pkg:cocoapods/MapsIndoors@3.24.0',
    'pkg:cocoapods/ShareKit@2.0#Twitter',
    'pkg:cocoapods/GoogleUtilities@7.5.2#NSData+zlib',
  ],
});

defType('composer', 'Composer', 'Composer PHP packages', {
  repo: 'https://packagist.org',
  ns: 'required',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  examples: [
    'pkg:composer/laravel/laravel@5.5.0',
  ],
});

defType('conan', 'Conan C/C++ packages', 'Conan C/C++ packages. The purl is designed to closely resemble the Conan-native <package-name>/<package-version>@<user>/<channel> syntax for package references as specified in https://docs.conan.io/en/1.46/cheatsheet.html#package-terminology', {
  repo: 'https://center.conan.io',
  ns: 'optional',
  qualifiers: [
    { key: 'user', requirement: 'optional' },
    { key: 'channel', requirement: 'optional' },
    { key: 'rrev', requirement: 'optional' },
    { key: 'prev', requirement: 'optional' },
  ],
  examples: [
    'pkg:conan/openssl@3.0.3',
    'pkg:conan/openssl.org/openssl@3.0.3?channel=stable&user=bincrafters',
    'pkg:conan/openssl.org/openssl@3.0.3?arch=x86_64&build_type=Debug&compiler=Visual%20Studio&compiler.runtime=MDd&compiler.version=16&os=Windows&prev=b429db8a0e324114c25ec387bfd8281f330d7c5c&rrev=93a82349c31917d2d674d22065c7a9ef9f380c8e&shared=True',
  ],
});

defType('conda', 'Conda', 'conda is for Conda packages', {
  repo: 'https://repo.anaconda.com',
  ns: 'prohibited',
  qualifiers: [
    { key: 'build', requirement: 'optional' },
    { key: 'channel', requirement: 'optional' },
    { key: 'subdir', requirement: 'optional' },
    { key: 'type', requirement: 'optional' },
  ],
  examples: [
    'pkg:conda/absl-py@0.4.1?build=py36h06a4308_0&channel=main&subdir=linux-64&type=tar.bz2',
  ],
});

defType('cpan', 'CPAN', 'Perl package distributions published on CPAN', {
  repo: 'https://www.cpan.org/',
  ns: 'optional',
  qualifiers: [
    { key: 'author', requirement: 'optional' },
    { key: 'distpath', requirement: 'optional' },
    { key: 'repository_url', requirement: 'optional' },
    { key: 'download_url', requirement: 'optional' },
    { key: 'vcs_url', requirement: 'optional' },
    { key: 'ext', requirement: 'optional', defaultValue: 'tar.gz' },
  ],
  examples: [
    'pkg:cpan/perl@5.42',
    'pkg:cpan/DBI@1.646',
    'pkg:cpan/SBOM-CycloneDX',
    'pkg:cpan/URI-PackageURL?author=GDT',
    'pkg:cpan/libwww-perl@6.76?author=OALDERS',
    'pkg:cpan/DateTime@1.55?author=DROLSKY&repository_url=backpan.perl.org',
    'pkg:cpan/Term-Gnuplot@0.90380906?distpath=authors%2Fid%2FI%2FIL%2FILYAZ%2Fmodules%2FTerm-Gnuplot-0.90380906.zip',
  ],
});

defType('cran', 'CRAN', 'CRAN R packages', {
  repo: 'https://cran.r-project.org',
  ns: 'prohibited',
  examples: [
    'pkg:cran/A3@1.0.0',
    'pkg:cran/rJava@1.0-4',
    'pkg:cran/caret@6.0-88',
  ],
});

defType('deb', 'Debian package', 'Debian packages, Debian derivatives, and Ubuntu packages', {
  ns: 'required',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  qualifiers: [
    { key: 'arch', requirement: 'optional' },
  ],
  examples: [
    'pkg:deb/debian/curl@7.50.3-1?arch=i386&distro=jessie',
    'pkg:deb/debian/dpkg@1.19.0.4?arch=amd64&distro=stretch',
    'pkg:deb/ubuntu/dpkg@1.19.0.4?arch=amd64',
    'pkg:deb/debian/attr@1:2.4.47-2?arch=source',
    'pkg:deb/debian/attr@1:2.4.47-2%2Bb1?arch=amd64',
  ],
});

defType('docker', 'Docker image', 'for Docker images', {
  repo: 'https://hub.docker.com',
  ns: 'optional',
  examples: [
    'pkg:docker/cassandra@latest',
    'pkg:docker/smartentry/debian@dc437cc87d10',
    'pkg:docker/customer/dockerimage@sha256%3A244fd47e07d10?repository_url=gcr.io',
  ],
});

defType('gem', 'RubyGems', 'RubyGems', {
  repo: 'https://rubygems.org',
  ns: 'prohibited',
  qualifiers: [
    { key: 'platform', requirement: 'optional', defaultValue: 'ruby' },
  ],
  examples: [
    'pkg:gem/ruby-advisory-db-check@0.12.4',
    'pkg:gem/jruby-launcher@1.1.2?platform=java',
  ],
});

defType('generic', 'Generic Package', 'The generic type is for plain, generic packages that do not fit anywhere else such as for "upstream-from-distro" packages. In particular this is handy for a plain version control repository such as a bare git repo in combination with a vcs_url', {
  useRepo: false,
  ns: 'optional',
  qualifiers: [
    { key: 'download_url', requirement: 'optional' },
    { key: 'checksum', requirement: 'optional' },
  ],
  examples: [
    'pkg:generic/openssl@1.1.10g',
    'pkg:generic/openssl@1.1.10g?download_url=https:%2F%2Fopenssl.org%2Fsource%2Fopenssl-1.1.0g.tar.gz&checksum=sha256:de4d501267da',
    'pkg:generic/bitwarderl?vcs_url=git%2Bhttps:%2F%2Fgit.fsfe.org%2Fdxtr%2Fbitwarderl%40cc55108da32',
  ],
});

defType('git', 'Git', 'Git-based source packages', {
  ns: 'required',
  examples: [
    'pkg:git/codeberg.org/forgejo/forgejo@a72d2c07cfca03b55371089de6aa230d8c951fa0#options/locale_readme.md',
    'pkg:git/cygwin.com/cgit/newlib-cygwin@6d049c54c3314da31d9ffac133a6a2f2dfecaac2',
    'pkg:git/projects.blender.org/blender/blender.git',
    'pkg:git/gitlab.gnome.org/GNOME/adwaita-fonts',
  ],
});

defType('github', 'GitHub', 'GitHub-based packages', {
  repo: 'https://github.com',
  ns: 'required',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  examples: [
    'pkg:github/package-url/purl-spec@244fd47e07d1004',
    'pkg:github/package-url/purl-spec@244fd47e07d1004#everybody/loves/dogs',
  ],
});

defType('golang', 'Go package', 'Go packages', {
  ns: 'required',
  subpath: 'optional',
  examples: [
    'pkg:golang/github.com/gorilla/context@234fd47e07d1004f0aed9c',
    'pkg:golang/google.golang.org/genproto#googleapis/api/annotations',
    'pkg:golang/github.com/gorilla/context@234fd47e07d1004f0aed9c#api',
  ],
});

defType('hackage', 'Haskell package', 'Haskell packages', {
  repo: 'https://hackage.haskell.org',
  ns: 'prohibited',
  nameNormRules: ['Apply kebab-case'],
  examples: [
    'pkg:hackage/a50@0.5',
    'pkg:hackage/AC-HalfInteger@1.2.1',
    'pkg:hackage/3d-graphics-examples@0.0.0.2',
  ],
});

defType('hex', 'Hex', 'Hex packages', {
  repo: 'https://repo.hex.pm',
  ns: 'optional',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  examples: [
    'pkg:hex/jason@1.1.2',
    'pkg:hex/acme/foo@2.3.',
    'pkg:hex/phoenix_html@2.13.3#priv/static/phoenix_html.js',
    'pkg:hex/bar@1.2.3?repository_url=https:%2F%2Fmyrepo.example.com',
  ],
});

defType('huggingface', 'HuggingFace models', 'Hugging Face ML models', {
  ns: 'required',
  versionCaseSensitive: false,
  examples: [
    'pkg:huggingface/distilbert/distilbert-base-uncased@043235d6088ecd3dd5fb5ca3592b6913fd516027',
    'pkg:huggingface/microsoft/deberta-v3-base@559062ad13d311b87b2c455e67dcd5f1c8f65111?repository_url=https:%2F%2Fhub-ci.huggingface.co',
  ],
});

defType('julia', 'Julia Package', 'Julia packages', {
  repo: 'https://github.com/JuliaRegistries/General',
  ns: 'prohibited',
  qualifiers: [
    { key: 'uuid', requirement: 'required' },
  ],
  examples: [
    'pkg:julia/Dates@1.9.0?uuid=ade2ca70-3891-5945-98fb-dc099432e06a',
    'pkg:julia/Dates?uuid=ade2ca70-3891-5945-98fb-dc099432e06a',
    'pkg:julia/RegisterQD@0.3.1?uuid=ac24ea0c-1830-11e9-18d4-81f172323054',
    'pkg:julia/RegisterQD@0.3.1?uuid=ac24ea0c-1830-11e9-18d4-81f172323054&repository_url=https:%2F%2Fgithub.com%2FHolyLab%2FHolyLabRegistry',
  ],
});

defType('luarocks', 'LuaRocks', 'Lua packages installed with LuaRocks', {
  ns: 'optional',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  qualifiers: [
    { key: 'repository_url', requirement: 'optional' },
  ],
  examples: [
    'pkg:luarocks/luasocket@3.1.0-1',
    'pkg:luarocks/hisham/luafilesystem@1.8.0-1',
    'pkg:luarocks/username/packagename@0.1.0-1?repository_url=https:%2F%2Fexample.com%2Fprivate_rocks_server%2F',
  ],
});

defType('maven', 'Maven', 'PURL type for Maven JARs and related artifacts', {
  repo: 'https://repo.maven.apache.org/maven2/',
  ns: 'required',
  qualifiers: [
    { key: 'classifier', requirement: 'optional' },
    { key: 'type', requirement: 'optional', defaultValue: 'jar' },
  ],
  examples: [
    'pkg:maven/org.apache.xmlgraphics/batik-anim@1.9.1',
    'pkg:maven/org.apache.xmlgraphics/batik-anim@1.9.1?type=pom',
    'pkg:maven/org.apache.xmlgraphics/batik-anim@1.9.1?classifier=sources',
    'pkg:maven/org.apache.xmlgraphics/batik-anim@1.9.1?type=zip&classifier=dist',
    'pkg:maven/net.sf.jacob-projec/jacob@1.14.3?classifier=x86&type=dll',
    'pkg:maven/net.sf.jacob-projec/jacob@1.14.3?classifier=x64&type=dll',
    'pkg:maven/groovy/groovy@1.0?repository_url=https:%2F%2Fmaven.google.com',
  ],
});

defType('mlflow', 'MLflow', 'MLflow ML models (Azure ML, Databricks, etc.)', {
  ns: 'prohibited',
  qualifiers: [
    { key: 'model_uuid', requirement: 'optional' },
    { key: 'run_id', requirement: 'optional' },
  ],
  examples: [
    'pkg:mlflow/creditfraud@3?repository_url=https:%2F%2Fwestus2.api.azureml.ms%2Fmlflow%2Fv1.0%2Fsubscriptions%2Fa50f2011-fab8-4164-af23-c62881ef8c95%2FresourceGroups%2FTestResourceGroup%2Fproviders%2FMicrosoft.MachineLearningServices%2Fworkspaces%2FTestWorkspace',
    'pkg:mlflow/trafficsigns@10?model_uuid=36233173b22f4c89b451f1228d700d49&run_id=410a3121-2709-4f88-98dd-dba0ef056b0a&repository_url=https:%2F%2Fadb-5245952564735461.0.azuredatabricks.net%2Fapi%2F2.0%2Fmlflow',
  ],
});

defType('npm', 'Node NPM packages', 'PURL type for npm packages', {
  repo: 'https://registry.npmjs.org/',
  ns: 'optional',
  examples: [
    'pkg:npm/foobar@12.3.1',
    'pkg:npm/%40angular/animation@12.3.1',
    'pkg:npm/mypackage@12.4.5?vcs_url=git:%2F%2Fhost.com%2F%2Fpath%2Fto%2Frepo.git%404345abcd34343',
  ],
});

defType('nuget', 'NuGet', 'NuGet .NET packages', {
  repo: 'https://www.nuget.org',
  ns: 'prohibited',
  examples: [
    'pkg:nuget/EnterpriseLibrary.Common@6.0.1304',
  ],
});

defType('oci', 'OCI image', 'For artifacts stored in registries that conform to the OCI Distribution Specification https://github.com/opencontainers/distribution-spec including container images built by Docker and others', {
  ns: 'prohibited',
  nameCaseSensitive: false,
  versionCaseSensitive: false,
  qualifiers: [
    { key: 'arch', requirement: 'optional' },
    { key: 'repository_url', requirement: 'optional' },
    { key: 'tag', requirement: 'optional' },
  ],
  examples: [
    'pkg:oci/debian@sha256%3A244fd47e07d10?repository_url=docker.io%2Flibrary%2Fdebian&arch=amd64&tag=latest',
    'pkg:oci/debian@sha256%3A244fd47e07d10?repository_url=ghcr.io%2Fdebian&tag=bullseye',
    'pkg:oci/static@sha256%3A244fd47e07d10?repository_url=gcr.io%2Fdistroless%2Fstatic&tag=latest',
    'pkg:oci/hello-wasm@sha256:244fd47e07d10?tag=v1',
  ],
});

defType('opam', 'Opam package', 'Opam packages', {
  repo: 'https://opam.ocaml.org',
  ns: 'prohibited',
  examples: [
    'pkg:opam/ocaml-base-compiler@5.2.0',
    'pkg:opam/git@3/16.1',
  ],
});

defType('otp', 'BEAM/OTP Application', 'BEAM/OTP applications written in Elixir, Erlang, Gleam and other BEAM languages', {
  useRepo: false,
  ns: 'prohibited',
  nameCaseSensitive: false,
  subpath: 'optional',
  qualifiers: [
    { key: 'repository_url', requirement: 'optional' },
    { key: 'platform', requirement: 'optional' },
    { key: 'arch', requirement: 'optional' },
  ],
  examples: [
    'pkg:otp/erts@10.6.3?platform=linux&arch=amd64&repository_url=https:%2F%2Fgithub.com%2Ferlang%2Fotp&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Ferlang%2Fotp.git',
    'pkg:otp/stdlib@3.11.2?repository_url=https:%2F%2Fgithub.com%2Ferlang%2Fotp&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Ferlang%2Fotp.git',
    'pkg:otp/crypto@4.6.4?platform=darwin&arch=x86_64&repository_url=https:%2F%2Fgithub.com%2Ferlang%2Fotp&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Ferlang%2Fotp.git',
    'pkg:otp/elixir@1.10.0?repository_url=https:%2F%2Fgithub.com%2Felixir-lang%2Felixir&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Felixir-lang%2Felixir.git',
    'pkg:otp/eex@1.10.0?repository_url=https:%2F%2Fgithub.com%2Felixir-lang%2Felixir&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Felixir-lang%2Felixir.git',
    'pkg:otp/logger@1.10.0?repository_url=https:%2F%2Fgithub.com%2Felixir-lang%2Felixir&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Felixir-lang%2Felixir.git',
    'pkg:otp/rebar@3.13.0?repository_url=https:%2F%2Fgithub.com%2Ferlang%2Frebar3&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Ferlang%2Frebar3.git',
    'pkg:otp/hex@2.1.1?repository_url=https:%2F%2Fgithub.com%2Fhexpm%2Fhex&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Fhexpm%2Fhex.git',
  ],
});

defType('pub', 'Pub', 'Dart and Flutter pub packages', {
  repo: 'https://pub.dartlang.org',
  ns: 'prohibited',
  nameCaseSensitive: false,
  nameNormRules: ['Replace non-[a-z] letters, non-[0-9] digits with underscore _'],
  namePermitted: '^[a-z0-9_]',
  examples: [
    'pkg:pub/characters@1.2.0',
    'pkg:pub/flutter@0.0.0',
  ],
});

defType('pypi', 'PyPI', 'Python packages', {
  repo: 'https://pypi.org',
  ns: 'prohibited',
  nameCaseSensitive: false,
  versionCaseSensitive: false,
  nameNormRules: ['The name shall be lowercase.', "Replace runs of consecutive dash '-', underscore '_', or dot '.' characters with a single dash '-'"],
  qualifiers: [
    { key: 'file_name', requirement: 'optional' },
  ],
  examples: [
    'pkg:pypi/django@1.11.1',
    'pkg:pypi/django@1.11.1?file_name=Django-1.11.1.tar.gz',
    'pkg:pypi/django@1.11.1?file_name=Django-1.11.1-py2.py3-none-any.whl',
    'pkg:pypi/django-allauth@12.23',
  ],
});

defType('qpkg', 'QNX package', 'QNX packages', {
  ns: 'required',
  nsCaseSensitive: false,
  examples: [
    'pkg:qpkg/blackberry/com.qnx.sdp@7.0.0.SGA201702151847',
    'pkg:qpkg/blackberry/com.qnx.qnx710.foo.bar.qux@0.0.4.01449T202205040833L',
  ],
});

defType('rpm', 'RPM', 'RPM packages', {
  ns: 'required',
  nsCaseSensitive: false,
  qualifiers: [
    { key: 'epoch', requirement: 'optional' },
    { key: 'arch', requirement: 'optional' },
  ],
  examples: [
    'pkg:rpm/fedora/curl@7.50.3-1.fc25?arch=i386&distro=fedora-25',
    'pkg:rpm/fedora/centerim@4.22.10-1.el6?arch=i686&epoch=1&distro=fedora-25',
  ],
});

defType('swid', 'Software Identification (SWID) Tag', 'PURL type for ISO-IEC 19770-2 Software Identification (SWID) tags', {
  useRepo: false,
  ns: 'optional',
  qualifiers: [
    { key: 'tag_id', requirement: 'required' },
    { key: 'tag_version', requirement: 'optional' },
    { key: 'patch', requirement: 'optional' },
    { key: 'tag_creator_name', requirement: 'optional' },
    { key: 'tag_creator_regid', requirement: 'optional' },
  ],
  examples: [
    'pkg:swid/Acme/example.com/Enterprise%2BServer@1.0.0?tag_id=75b8c285-fa7b-485b-b199-4745e3004d0d',
    'pkg:swid/Fedora@29?tag_id=org.fedoraproject.Fedora-29',
    'pkg:swid/Adobe%2BSystems%2BIncorporated/Adobe%2BInDesign@CC?tag_id=CreativeCloud-CS6-Win-GM-MUL',
  ],
});

defType('swift', 'Swift packages', 'Swift packages', {
  ns: 'required',
  examples: [
    'pkg:swift/github.com/Alamofire/Alamofire@5.4.3',
    'pkg:swift/github.com/RxSwiftCommunity/RxFlow@2.12.4',
  ],
});

defType('vcpkg', 'Vcpkg C/C++ packages', 'Packages from the vcpkg C/C++ package manager', {
  repo: 'https://github.com/microsoft/vcpkg/',
  ns: 'prohibited',
  qualifiers: [
    { key: 'port_version', requirement: 'optional' },
    { key: 'repository_revision', requirement: 'optional' },
    { key: 'triplet', requirement: 'optional' },
    { key: 'vcs_url', requirement: 'optional' },
  ],
  examples: [
    'pkg:vcpkg/bzip2@1.0.8?port_version=6',
    'pkg:vcpkg/zlib@1.3.1?triplet=x64-linux&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Fmicrosoft%2Fvcpkg%40b5d3197b1a8a3f4c2d9e0f1a2b3c4d5e6f708192',
    'pkg:vcpkg/ffmpeg@5.1.2?repository_url=https:%2F%2Fgithub.com%2Fazure-sdk%2Fvcpkg',
    'pkg:vcpkg/zlib@1.3.1?repository_url=https:%2F%2Fgithub.com%2Fazure-sdk%2Fvcpkg&triplet=x64-linux&vcs_url=git%2Bhttps:%2F%2Fgithub.com%2Fazure-sdk%2Fvcpkg%40b5d3197b1a8a3f4c2d9e0f1a2b3c4d5e6f708192',
    'pkg:vcpkg/llvm@15.0.7?repository_url=file:%2F%2F%2FC:%2Flocal-registry%2Fvcpkg',
    'pkg:vcpkg/bzip2@1.0.8?port_version=6&repository_revision=84a143e4caf6b70db57f28d04c41df4a85c480fa&triplet=x64-linux',
  ],
});

defType('vscode-extension', 'VS Code Extension packages', 'VS Code Extension packages', {
  repo: 'https://marketplace.visualstudio.com/vscode',
  ns: 'required',
  nsCaseSensitive: false,
  nameCaseSensitive: false,
  versionCaseSensitive: false,
  qualifiers: [
    { key: 'platform', requirement: 'optional', defaultValue: 'universal' },
  ],
  examples: [
    'pkg:vscode-extension/ms-python/python@2023.25.10292213',
    'pkg:vscode-extension/muhammad-sammy/csharp@2.15.30?repository_url=https:%2F%2Fopen-vsx.org',
    'pkg:vscode-extension/golang/go@0.39.1?platform=win32-x64',
  ],
});

defType('yocto', 'Yocto Project', 'Yocto Project recipes', {
  ns: 'optional',
  nsCaseSensitive: false,
  qualifiers: [
    { key: 'repository_url', requirement: 'optional' },
    { key: 'layer_version', requirement: 'optional' },
  ],
  examples: [
    'pkg:yocto/core/glibc@2.35',
    'pkg:yocto/core/glibc@2.35&repository_url=https:%2F%2Fgit.openembedded.org%2Fopenembedded-core&layer_version=kirkstone',
    'pkg:yocto/core/glibc@2.35&repository_url=https:%2F%2Fgit.openembedded.org%2Fopenembedded-core&layer_version=25ba9895b9',
    'pkg:yocto/core/glibc@2.35&repository_url=https:%2F%2Fgit.openembedded.org%2Fopenembedded-core&layer_version=25ba9895b98715adb66a06e50f644aea2e2c9eb6',
    'pkg:yocto/xilinx/u-boot-xlnx-uenv@1.0.0',
    'pkg:yocto/odroid-layer/emmc@1.0.0?layer_version=4e07fab&repository_url=https:%2F%2Fgithub.com%2Fakuster%2Fmeta-odroid',
  ],
});
