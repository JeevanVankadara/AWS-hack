# Run by `sam build`. Installs the Linux arm64 wheels, so no Docker is needed, and leaves out the
# libraries' own tests to stay under Lambda's 250 MB limit. boto3 comes with the Lambda runtime.
build-SolverFunction:
	python3 -m pip install --quiet --disable-pip-version-check --target "$(ARTIFACTS_DIR)" \
		--platform manylinux2014_aarch64 --platform manylinux_2_27_aarch64 --platform manylinux_2_28_aarch64 \
		--python-version 3.13 --implementation cp --only-binary=:all: -r requirements.txt
	rm -rf "$(ARTIFACTS_DIR)/pandas/tests" "$(ARTIFACTS_DIR)/bin"
	find "$(ARTIFACTS_DIR)/numpy" -type d -name tests -prune -exec rm -rf {} +
	find "$(ARTIFACTS_DIR)" -type d -name __pycache__ -prune -exec rm -rf {} +
	cp solver.py explain.py handler.py hall.json "$(ARTIFACTS_DIR)/"
