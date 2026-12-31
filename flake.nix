{
  description = "Guzi, a German-language Hanzi Explorer over Andreas Guder's Etymographien";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    chars-guder = {
      url = "github:shanzhu-lab/chars-guder";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    chars-makemeahanzi.follows = "chars-guder/chars-makemeahanzi";
    chars-hsk = {
      url = "github:shanzhu-lab/chars-hsk";
      inputs.nixpkgs.follows = "nixpkgs";
    };
    dict-handedict = {
      url = "github:shanzhu-lab/dict-handedict";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      nixpkgs,
      chars-guder,
      chars-makemeahanzi,
      chars-hsk,
      dict-handedict,
      ...
    }:
    let
      inherit (nixpkgs) lib;

      forAllSystems =
        f:
        lib.genAttrs [ "x86_64-linux" "aarch64-linux" "aarch64-darwin" ] (
          system: f (import nixpkgs { inherit system; })
        );

      nodejs = pkgs: pkgs.nodejs_22;

      data =
        pkgs:
        let
          build = input: input.packages.${pkgs.stdenv.hostPlatform.system}.default;
          nodeModules = pkgs.importNpmLock.buildNodeModules {
            npmRoot = ./.;
            nodejs = nodejs pkgs;
          };
        in
        pkgs.runCommand "guzi-data"
          {
            nativeBuildInputs = [ (nodejs pkgs) ];
            meta = {
              description = "The datasets of Guzi, cut from the builds of the data repositories";
              license = [
                lib.licenses.cc-by-sa-40
                lib.licenses.arphicpl
                lib.licenses.mit
                lib.licenses.asl20
              ];
            };
          }
          ''
            cmp ${build chars-makemeahanzi}/LICENSES/Arphic-1999.txt ${./static/licenses/ARPHICPL.TXT}
            mkdir scripts
            cp ${./package.json} package.json
            cp ${./scripts/data.ts} scripts/data.ts
            ln -s ${nodeModules}/node_modules node_modules
            node scripts/data.ts ${build chars-guder} ${build chars-makemeahanzi} ${build chars-hsk} ${build dict-handedict} \
              ${pkgs.spdx-license-list-data.text}/text $out
          '';
    in
    {
      packages = forAllSystems (pkgs: {
        data = data pkgs;
      });

      devShells = forAllSystems (pkgs: {
        default = pkgs.mkShell {
          packages = [
            (nodejs pkgs)
            pkgs.uv
          ];
          shellHook = ''
            if [ -f scripts/data.ts ]; then
              (cd ${data pkgs} && find . -type f) | while read -r file; do
                cmp -s "${data pkgs}/$file" "data/$file" || install -D -m 644 "${data pkgs}/$file" "data/$file"
              done
            fi
          '';
        };
      });
    };
}
