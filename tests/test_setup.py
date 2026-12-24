def test_heist_package_can_be_imported():
    import heist

    assert heist.__name__ == "heist"
